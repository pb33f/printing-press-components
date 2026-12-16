// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, nothing, svg, type PropertyValues, type TemplateResult} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {repeat} from 'lit/directives/repeat.js';
import type {ElkExtendedEdge, ElkLabel, ElkNode} from 'elkjs';
import {LightElement} from '../base/light-element.js';
import {createInProcessElkWorker, type LayoutResponse} from '../explorer/elk-layout.js';
import {edgePath, isEdgeCurve, sectionPoints, type EdgeCurve} from '../explorer/edge-paths.js';
import type {GraphPoint} from '../explorer/model.js';
import {classCardTemplate, classGraphLegend, classGraphLegendMarks, type ClassGraphLegendMarks} from './card-templates.js';
import {relationStyle, type ClassGraphClass, type ClassGraphData, type ClassGraphRelation, type ClassMarkerShape, type ClassRelationKind} from './model.js';

export * from './model.js';
export * from './renderer.js';
export {
    registerClassCardTemplate,
    classCardTemplate,
    defaultClassCardTemplate,
    classCardHeader,
    classCardMember,
    classCardChips,
    classCardType,
    classCardTypeLink,
    classGraphLegend,
    classGraphLegendMarks,
    CLASS_CARD_ENUM_VALUES,
    CLASS_CARD_LINK_ARROW,
    type ClassCardTemplate,
    type ClassGraphLegendMarks,
} from './card-templates.js';

/** The way the layout runs, as ELK names it. */
export type ClassGraphDirection = 'DOWN' | 'UP' | 'RIGHT' | 'LEFT';

/** Makes the worker that runs ELK. A host sets one when it has its own. */
export type ClassGraphElkWorkerFactory = () => Worker;

/** A size in layout units. */
export interface ClassGraphSize {
    width: number;
    height: number;
}

/** Fired on the graph once it has drawn a layout. */
export const CLASS_GRAPH_DRAWN = 'pp-class-graph-drawn';

/** Fired on the graph when it pans to a class. The detail names the class. */
export const CLASS_GRAPH_FOCUS = 'pp-class-graph-focus';

/** The detail of a pp-class-graph-focus event. */
export interface ClassGraphFocusDetail {
    id: string;
}

type Phase = 'idle' | 'measure' | 'drawn' | 'error';

interface PlacedCard {
    cls: ClassGraphClass;
    x: number;
    y: number;
    width: number;
    height: number;
}

interface PlacedLabel {
    text: string;
    role: 'label' | 'cardinality';
    x: number;
    y: number;
    width: number;
    height: number;
}

interface PlacedEdge {
    id: string;
    kind: ClassRelationKind;
    dashed: boolean;
    marker: ClassMarkerShape;
    end: 'source' | 'target';
    points: GraphPoint[];
    labels: PlacedLabel[];
}

interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

// How far each marker reaches along its line. The line stops short by this
// much, so a hollow marker is not crossed by it.
const MARKER_LENGTH: Readonly<Record<ClassMarkerShape, number>> = {
    'triangle': 12,
    'diamond-filled': 14,
    'diamond-hollow': 14,
    'arrow': 0,
    'cross': 0,
};

// Each graph gets its own marker ids: markers live in the page, so two
// graphs on one page must not share them.
let graphCount = 0;

/** The labels one relation carries, in the order they are measured and laid out. */
function relationLabels(rel: ClassGraphRelation): {text: string; role: 'label' | 'cardinality'}[] {
    const labels: {text: string; role: 'label' | 'cardinality'}[] = [];
    if (rel.label) labels.push({text: rel.label, role: 'label'});
    if (rel.cardinality) labels.push({text: rel.cardinality, role: 'cardinality'});
    return labels;
}

// trimEnd moves the last point back along its run by `length`, so the line
// ends where the marker starts. A run shorter than that is left alone.
function trimEnd(points: GraphPoint[], length: number): GraphPoint[] {
    if (length <= 0 || points.length < 2) return points;
    const end = points[points.length - 1];
    const before = points[points.length - 2];
    const run = Math.hypot(end.x - before.x, end.y - before.y);
    if (run <= length) return points;
    const k = (run - length) / run;
    return [...points.slice(0, -1), {x: before.x + (end.x - before.x) * k, y: before.y + (end.y - before.y) * k}];
}

// withImplicitClasses adds a plain class for each name a relation uses that
// the diagram does not hold, as Mermaid draws one.
function withImplicitClasses(data: ClassGraphData): ClassGraphClass[] {
    const classes = [...data.classes];
    const ids = new Set(classes.map((c) => c.id));
    for (const rel of data.relations) {
        for (const id of [rel.source, rel.target]) {
            if (!ids.has(id)) {
                ids.add(id);
                classes.push({id, name: id});
            }
        }
    }
    return classes;
}

function trimStart(points: GraphPoint[], length: number): GraphPoint[] {
    return trimEnd([...points].reverse(), length).reverse();
}

/**
 * `<pp-class-graph>` draws a class diagram as HTML cards, laid out by ELK,
 * with UML relation lines between them. The reader can pan and zoom it, as
 * they can a Mermaid diagram.
 *
 * It renders in light DOM. Every part has a `pp-class-graph__*` or
 * `pp-class-card__*` class. Cards and lines take the `--pp-graph-*` shape
 * tokens the dependency explorer uses, and the `--pp-diagram-*` text tokens
 * Mermaid uses, so one set of tokens styles every diagram. A theme that wants
 * other card markup registers it with `registerClassCardTemplate`; the graph
 * measures each card, so any markup fits. Two tokens are read when the graph
 * draws: `--pp-graph-canvas-pattern` (`none` or `dots`) and
 * `--pp-graph-edge-curve` (`bundle`, `rounded` or `straight`).
 *
 * A type that names another class in the diagram is a button. Pressing it,
 * by mouse or keyboard, pans the view to that class and highlights its card
 * (see `focusClass`). A legend at the foot of the graph explains the row
 * marks the diagram uses.
 *
 * @fires pp-class-graph-drawn - the graph has drawn a layout.
 * @fires pp-class-graph-focus - the graph has panned to a class.
 */
@customElement('pp-class-graph')
export class ClassGraph extends LightElement {

    /**
     * Makes the ELK layout worker. Set it before any graph is made. With
     * none, ELK runs on the page's own thread.
     */
    static elkWorkerFactory: ClassGraphElkWorkerFactory | null = null;

    /**
     * Reads the size of a measured card or label. The default reads the
     * element's layout box, which transforms do not change. A page with no
     * layout (a test) sets its own.
     */
    static measure: (element: HTMLElement) => ClassGraphSize = (element) => ({
        width: element.offsetWidth,
        height: element.offsetHeight,
    });

    /** The diagram to draw. */
    @property({attribute: false}) data: ClassGraphData | null = null;

    /**
     * The way the layout runs. Down puts each relation's source above its
     * target, as Mermaid does. Empty (the default) lays the graph out down and
     * right, and keeps the one that shows the cards larger in the frame;
     * down wins a near tie.
     */
    @property() direction: ClassGraphDirection | '' = '';

    @state() private phase: Phase = 'idle';
    @state() private error = '';
    /** The class whose card is highlighted, after a link pans to it. */
    @state() private highlighted = '';

    /** The view box, read by hosts that fit the diagram to their frame. */
    zoomX: number | null = null;
    zoomY: number | null = null;
    zoomW: number | null = null;
    zoomH: number | null = null;

    // The classes drawn: the data's, and a plain one for each name a relation uses that it lacks.
    private classes: ClassGraphClass[] = [];
    private cards: PlacedCard[] = [];
    private edges: PlacedEdge[] = [];
    private bounds: Bounds = {x: 0, y: 0, width: 0, height: 0};
    private initial: Bounds = {x: 0, y: 0, width: 0, height: 0};
    private zoomMax = 50000;
    private zoomMin = 50;
    private pattern = 'none';
    private curve: EdgeCurve = 'bundle';

    private readonly markerPrefix = `pp-class-graph-${++graphCount}`;
    private worker: Worker | null = null;
    private layoutToken = 0;
    private requestId = 0;
    private resizeObserver: ResizeObserver | null = null;
    private resized: (() => void) | null = null;
    private grabbed = false;
    private dragging = false;
    private readonly dragThreshold = 5;
    private startX = 0;
    private startY = 0;
    private dragStartX = 0;
    private dragStartY = 0;
    // True once a press has moved far enough to drag, so the click that
    // ends the drag does not follow a link.
    private dragMoved = false;
    private legendMarks: ClassGraphLegendMarks = {required: false, optional: false, link: false};

    connectedCallback(): void {
        super.connectedCallback();
        this.resizeObserver = new ResizeObserver(() => {
            if (this.offsetWidth > 0 && this.resized) {
                const resume = this.resized;
                this.resized = null;
                resume();
            }
        });
        this.resizeObserver.observe(this);
    }

    disconnectedCallback(): void {
        super.disconnectedCallback();
        this.layoutToken++;
        this.worker?.terminate();
        this.worker = null;
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.resized = null;
    }

    /** The drawn diagram, or null before it has drawn. */
    get svg(): SVGSVGElement | null {
        return this.phase === 'drawn' ? this.querySelector('svg.pp-class-graph__svg') : null;
    }

    /** True once a layout is drawn. */
    get drawn(): boolean {
        return this.phase === 'drawn';
    }

    protected willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        if (changed.has('data') || changed.has('direction')) {
            this.layoutToken++;
            this.error = '';
            this.classes = this.data ? withImplicitClasses(this.data) : [];
            this.legendMarks = classGraphLegendMarks(this.classes);
            this.highlighted = '';
            this.phase = this.classes.length > 0 ? 'measure' : 'idle';
            this.readTokens();
        }
    }

    protected updated(changed: PropertyValues): void {
        super.updated(changed);
        if ((changed.has('data') || changed.has('direction')) && this.phase === 'measure') {
            void this.layout(this.layoutToken);
        }
    }

    /** Lays the diagram out again, with the cards measured as they are now. */
    async refresh(): Promise<void> {
        if (!this.data || this.data.classes.length === 0) return;
        const token = ++this.layoutToken;
        this.phase = 'measure';
        await this.updateComplete;
        await this.layout(token);
    }

    // --- layout ----------------------------------------------------------

    private async layout(token: number): Promise<void> {
        const data = this.data;
        if (!data) return;
        try {
            // Cards are measured in the theme's fonts, so the fonts load first.
            await document.fonts?.ready;
            await this.updateComplete;
            if (token !== this.layoutToken) return;
            let sizes = this.measureAll();
            // A hidden graph (a closed tab or dialog) measures nothing. It
            // waits until it is shown, then measures again.
            while (!sizes) {
                await new Promise<void>((resolve) => { this.resized = resolve; });
                if (token !== this.layoutToken) return;
                sizes = this.measureAll();
            }
            const result = await this.bestLayout(data, sizes);
            if (token !== this.layoutToken) return;
            this.place(data, result);
            this.phase = 'drawn';
            await this.updateComplete;
            if (token !== this.layoutToken) return;
            this.dispatchEvent(new CustomEvent(CLASS_GRAPH_DRAWN));
        } catch (error) {
            if (token !== this.layoutToken) return;
            console.error('[class-graph] layout failed:', error);
            this.error = error instanceof Error ? error.message : 'Unknown error';
            this.phase = 'error';
        }
    }

    // measureAll reads every card and label from the measuring layer. It
    // gives null while the graph is hidden, when nothing has a size.
    private measureAll(): {cards: ClassGraphSize[]; labels: ClassGraphSize[][]} | null {
        const layer = this.querySelector(':scope > .pp-class-graph__canvas > .pp-class-graph__measure');
        if (!layer || !this.data) return null;
        const cards = [...layer.querySelectorAll<HTMLElement>(':scope > .pp-class-graph__measure-card')].map((el) => ClassGraph.measure(el));
        if (cards.length !== this.classes.length || cards.some((s) => s.width <= 0 || s.height <= 0)) return null;
        const labels: ClassGraphSize[][] = this.data.relations.map(() => []);
        for (const el of layer.querySelectorAll<HTMLElement>(':scope > .pp-class-graph__measure-label')) {
            const edge = Number(el.dataset.edge);
            labels[edge]?.push(ClassGraph.measure(el));
        }
        return {cards, labels};
    }

    // bestLayout runs the layout in each direction it may use, and keeps the
    // one that fits the frame at the larger scale.
    private async bestLayout(data: ClassGraphData, sizes: {cards: ClassGraphSize[]; labels: ClassGraphSize[][]}): Promise<ElkNode> {
        const directions: ClassGraphDirection[] = this.direction ? [this.direction] : ['DOWN', 'RIGHT'];
        const frameW = this.offsetWidth || 1, frameH = this.offsetHeight || 1;
        let best: ElkNode | null = null;
        let bestScale = 0;
        for (const direction of directions) {
            const graph = await this.runElk(this.elkGraph(data, sizes, direction));
            const scale = Math.min(frameW / (graph.width || 1), frameH / (graph.height || 1));
            // Down is the Mermaid way; another direction must fit clearly larger.
            if (!best || scale > bestScale * 1.15) {
                best = graph;
                bestScale = scale;
            }
        }
        return best!;
    }

    private layoutOptions(direction: ClassGraphDirection): Record<string, string> {
        return {
            'elk.algorithm': 'layered',
            'elk.direction': direction,
            'elk.edgeRouting': 'ORTHOGONAL',
            'elk.spacing.nodeNode': '48',
            'elk.layered.spacing.nodeNodeBetweenLayers': '64',
            'elk.spacing.edgeNode': '24',
            'elk.spacing.edgeEdge': '16',
            'elk.layered.spacing.edgeNodeBetweenLayers': '24',
            'elk.spacing.edgeLabel': '4',
            'elk.edgeLabels.inline': 'true',
            'elk.layered.unnecessaryBendpoints': 'true',
            'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
            'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
            'elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST',
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        };
    }

    private elkGraph(data: ClassGraphData, sizes: {cards: ClassGraphSize[]; labels: ClassGraphSize[][]}, direction: ClassGraphDirection): ElkNode {
        const children: ElkNode[] = this.classes.map((cls, i) => ({id: cls.id, ...sizes.cards[i]}));
        const edges: ElkExtendedEdge[] = [];
        data.relations.forEach((rel, i) => {
            const labels: ElkLabel[] = relationLabels(rel).map((label, j) => ({
                id: `e${i}-l${j}`,
                text: label.text,
                ...(sizes.labels[i]?.[j] ?? {width: 0, height: 0}),
                layoutOptions: {'elk.edgeLabels.placement': label.role === 'cardinality' ? 'HEAD' : 'CENTER'},
            }));
            edges.push({id: `e${i}`, sources: [rel.source], targets: [rel.target], labels});
        });
        return {id: 'root', layoutOptions: this.layoutOptions(direction), children, edges};
    }

    private runElk(graph: ElkNode): Promise<ElkNode> {
        this.worker ??= ClassGraph.elkWorkerFactory?.() ?? createInProcessElkWorker();
        const worker = this.worker;
        const requestId = ++this.requestId;
        return new Promise((resolve, reject) => {
            const cleanup = () => {
                worker.removeEventListener('message', onMessage);
                worker.removeEventListener('error', onError);
            };
            const onMessage = (event: MessageEvent<LayoutResponse>) => {
                if (event.data.requestId !== requestId) return;
                cleanup();
                if (event.data.success) resolve(event.data.graph as ElkNode);
                else reject(new Error(event.data.error));
            };
            const onError = (event: ErrorEvent) => {
                cleanup();
                reject(new Error(`Worker error: ${event.message}`));
            };
            worker.addEventListener('message', onMessage as EventListener);
            worker.addEventListener('error', onError as EventListener);
            worker.postMessage({requestId, graph, layoutOptions: graph.layoutOptions});
        });
    }

    // place turns ELK's answer into cards, lines and labels, and finds the
    // box that holds them all.
    private place(data: ClassGraphData, graph: ElkNode): void {
        const byId = new Map(this.classes.map((cls) => [cls.id, cls]));
        this.cards = (graph.children ?? []).flatMap((child) => {
            const cls = byId.get(child.id);
            if (!cls) return [];
            return [{cls, x: child.x ?? 0, y: child.y ?? 0, width: child.width ?? 0, height: child.height ?? 0}];
        });
        this.edges = (graph.edges ?? []).flatMap((edge) => {
            const index = Number(edge.id.slice(1));
            const rel = data.relations[index];
            if (!rel || !edge.sections?.length) return [];
            const style = relationStyle(rel.kind);
            const texts = relationLabels(rel);
            let points = edge.sections.flatMap((section, i) => {
                const pts = sectionPoints(section, true);
                return i === 0 ? pts : pts.slice(1);
            });
            const length = MARKER_LENGTH[style.marker];
            points = style.end === 'source' ? trimStart(points, length) : trimEnd(points, length);
            const labels = (edge.labels ?? []).map((label, j) => ({
                text: texts[j]?.text ?? label.text ?? '',
                role: texts[j]?.role ?? 'label',
                x: label.x ?? 0,
                y: label.y ?? 0,
                width: label.width ?? 0,
                height: label.height ?? 0,
            }));
            return [{id: edge.id, kind: rel.kind, dashed: style.dashed, marker: style.marker, end: style.end, points, labels}];
        });

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const grow = (x: number, y: number, w = 0, h = 0) => {
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x + w);
            maxY = Math.max(maxY, y + h);
        };
        for (const card of this.cards) grow(card.x, card.y, card.width, card.height);
        for (const edge of this.edges) {
            for (const p of edge.points) grow(p.x, p.y);
            for (const l of edge.labels) grow(l.x, l.y, l.width, l.height);
        }
        if (!Number.isFinite(minX)) {
            minX = minY = 0;
            maxX = maxY = 1;
        }
        this.bounds = {x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY)};
        this.fit();
    }

    // fit sets the first view box: the graph with a margin, as the Mermaid
    // renderer sets its own, so a host fits both the same way.
    private fit(): void {
        const {x, y, width, height} = this.bounds;
        const padX = width * 0.15, padY = height * 0.15;
        this.initial = {x: x - padX, y: y - padY, width: width + padX * 2, height: height + padY * 2};
        this.zoomX = this.initial.x;
        this.zoomY = this.initial.y;
        this.zoomW = this.initial.width;
        this.zoomH = this.initial.height;
        this.zoomMax = Math.max(this.initial.width * 10, 50000);
        this.zoomMin = Math.min(this.initial.width * 0.01, 50);
    }

    // readTokens reads the two tokens CSS cannot apply on its own.
    private readTokens(): void {
        const style = getComputedStyle(this);
        this.pattern = style.getPropertyValue('--pp-graph-canvas-pattern').trim() || 'none';
        const curve = style.getPropertyValue('--pp-graph-edge-curve').trim();
        this.curve = isEdgeCurve(curve) ? curve : 'bundle';
    }

    // --- pan and zoom ----------------------------------------------------

    private setViewBox(x: number, y: number, w: number, h: number): void {
        this.svg?.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
        this.zoomX = x;
        this.zoomY = y;
        this.zoomW = w;
        this.zoomH = h;
    }

    private zoom(scale: number): void {
        if (!this.svg || this.zoomW === null || this.zoomH === null || this.zoomX === null || this.zoomY === null) return;
        scale = Math.abs(scale) < 0.02 ? Math.sign(scale) * 0.02 : scale;
        const w2 = this.zoomW + this.zoomW * scale, h2 = this.zoomH + this.zoomH * scale;
        if (w2 >= this.zoomMax || w2 <= this.zoomMin) return;
        this.setViewBox(this.zoomX + this.zoomW / 2 - w2 / 2, this.zoomY + this.zoomH / 2 - h2 / 2, w2, h2);
    }

    zoomIn(): void {
        this.zoom(-0.1);
    }

    zoomOut(): void {
        this.zoom(0.1);
    }

    /** resetZoom shows the whole graph again. */
    resetZoom(): void {
        if (!this.svg) return;
        this.setViewBox(this.initial.x, this.initial.y, this.initial.width, this.initial.height);
    }

    /**
     * focusClass pans the view to center a class card, keeps the zoom, and
     * highlights the card. If the card is larger than the view, the view
     * grows to hold it. Keyboard focus moves to the card, so a reader who
     * followed a link by keyboard goes on from there. It returns false when
     * the graph has not drawn that class.
     */
    focusClass(id: string): boolean {
        const card = this.cards.find((c) => c.cls.id === id);
        if (!card || !this.svg || this.zoomW === null || this.zoomH === null) return false;
        const w = Math.max(this.zoomW, card.width * 1.2);
        const h = Math.max(this.zoomH, card.height * 1.2);
        this.setViewBox(card.x + card.width / 2 - w / 2, card.y + card.height / 2 - h / 2, w, h);
        this.highlighted = id;
        void this.updateComplete.then(() => {
            [...this.querySelectorAll<HTMLElement>('.pp-class-graph__node-body')].find((el) => el.dataset.classId === id)?.focus({preventScroll: true});
        });
        this.dispatchEvent(new CustomEvent<ClassGraphFocusDetail>(CLASS_GRAPH_FOCUS, {detail: {id}}));
        return true;
    }

    // onClick follows a type link to the class it names.
    private onClick(evt: MouseEvent): void {
        const link = (evt.target as Element | null)?.closest?.('.pp-class-card__type-link') as HTMLElement | null;
        if (!link) return;
        evt.preventDefault();
        if (this.dragMoved) return;
        const ref = link.dataset.ref;
        if (ref) this.focusClass(ref);
    }

    private onWheel(evt: WheelEvent): void {
        // On a reading page a plain wheel scrolls the page past the diagram;
        // a pinch (which the browser sends with ctrlKey) or Ctrl/Cmd and the
        // wheel zooms it. Opened on its own (a dialog, or full screen) there
        // is no page to scroll, so the wheel zooms.
        const ownView = this.closest("wa-dialog, dialog") !== null || Boolean(document.fullscreenElement);
        if (!ownView && !evt.ctrlKey && !evt.metaKey) return;
        evt.preventDefault();
        const svgEl = this.svg;
        if (!svgEl || this.zoomW === null || this.zoomH === null || this.zoomX === null || this.zoomY === null) return;
        let scale = evt.deltaY / 1000;
        scale = Math.abs(scale) < 0.02 ? 0.02 * Math.sign(evt.deltaY) : scale;
        const pt = new DOMPoint(evt.clientX, evt.clientY).matrixTransform(svgEl.getScreenCTM()?.inverse());
        const {zoomX: x, zoomY: y, zoomW: width, zoomH: height} = this;
        const w2 = width + width * scale, h2 = height + height * scale;
        const x2 = pt.x - ((pt.x - x) / width) * w2;
        const y2 = pt.y - ((pt.y - y) / height) * h2;
        if (w2 >= this.zoomMax || w2 <= this.zoomMin || [x2, y2, w2, h2].some(Number.isNaN)) return;
        this.setViewBox(x2, y2, w2, h2);
    }

    private onMouseDown(evt: MouseEvent): void {
        if (this.zoomX === null || this.zoomY === null) return;
        this.grabbed = true;
        this.startX = evt.clientX;
        this.startY = evt.clientY;
        this.dragStartX = this.zoomX;
        this.dragStartY = this.zoomY;
        this.dragMoved = false;
    }

    private onMouseUp(): void {
        this.grabbed = false;
        this.setDragging(false);
    }

    private onMouseMove(evt: MouseEvent): void {
        const svgEl = this.svg;
        if (!this.grabbed || !svgEl || this.zoomW === null || this.zoomH === null) return;
        if (!this.dragging && Math.hypot(evt.clientX - this.startX, evt.clientY - this.startY) > this.dragThreshold) {
            this.setDragging(true);
            this.dragMoved = true;
        }
        if (!this.dragging) return;
        // One screen pixel is this many layout units, the way the view box is fitted (meet).
        const unit = Math.max(this.zoomW / (svgEl.clientWidth || 1), this.zoomH / (svgEl.clientHeight || 1));
        this.setViewBox(
            this.dragStartX - (evt.clientX - this.startX) * unit,
            this.dragStartY - (evt.clientY - this.startY) * unit,
            this.zoomW, this.zoomH);
    }

    // The grabbing cursor is a class, so a theme can choose the cursor.
    private setDragging(dragging: boolean): void {
        this.dragging = dragging;
        this.querySelector(':scope > .pp-class-graph__canvas')?.classList.toggle('pp-class-graph__canvas--dragging', dragging);
    }

    // --- rendering -------------------------------------------------------

    private renderMeasure(data: ClassGraphData): TemplateResult {
        const template = classCardTemplate();
        return html`<div class="pp-class-graph__measure" aria-hidden="true">
            ${this.classes.map((cls) => html`<div class="pp-class-graph__measure-card">${template(cls)}</div>`)}
            ${data.relations.map((rel, i) => relationLabels(rel).map((label) =>
                html`<div class="pp-class-graph__measure-label" data-edge=${i}>${this.renderLabelContent(label.text, label.role)}</div>`))}
        </div>`;
    }

    private renderLabelContent(text: string, role: 'label' | 'cardinality'): TemplateResult {
        return html`<div class="pp-class-graph__label pp-class-graph__label--${role}">${text}</div>`;
    }

    private renderMarkers(): TemplateResult {
        const p = this.markerPrefix;
        // Every marker points along +x and is drawn at one layout unit to one
        // marker unit, so markers keep their size at any line width. The
        // shapes with a body start at 0, where the trimmed line ends; the
        // open arrow and the cross end at 0, on the line's end.
        const marker = (shape: ClassMarkerShape, box: string, body: TemplateResult) => {
            const [, , w, h] = box.split(' ').map(Number);
            return svg`<marker id="${p}-${shape}" class="pp-class-graph__marker pp-class-graph__marker--${shape}"
                viewBox=${box} refX="0" refY="0" markerWidth=${w} markerHeight=${h}
                markerUnits="userSpaceOnUse" orient="auto-start-reverse" overflow="visible">${body}</marker>`;
        };
        return svg`<defs>
            ${marker('triangle', '0 -7 13 14', svg`<path d="M 0 -6 L 12 0 L 0 6 Z"></path>`)}
            ${marker('diamond-filled', '0 -6 15 12', svg`<path d="M 0 0 L 7 -5 L 14 0 L 7 5 Z"></path>`)}
            ${marker('diamond-hollow', '0 -6 15 12', svg`<path d="M 0 0 L 7 -5 L 14 0 L 7 5 Z"></path>`)}
            ${marker('arrow', '-11 -6 12 12', svg`<path d="M -10 -5 L 0 0 L -10 5"></path>`)}
            ${marker('cross', '-11 -5 11 10', svg`<path d="M -10 -4 L -2 4 M -10 4 L -2 -4"></path>`)}
        </defs>`;
    }

    private renderEdge(edge: PlacedEdge): TemplateResult {
        const classes = ['pp-class-graph__edge', `pp-class-graph__edge--${edge.kind}`];
        if (edge.dashed) classes.push('pp-class-graph__edge--dashed');
        const url = `url(#${this.markerPrefix}-${edge.marker})`;
        return svg`<path class=${classes.join(' ')} d=${edgePath(edge.points, this.curve)}
            marker-start=${edge.end === 'source' ? url : nothing}
            marker-end=${edge.end === 'target' ? url : nothing}></path>`;
    }

    private renderLabels(edge: PlacedEdge): TemplateResult[] {
        return edge.labels.map((label) => svg`<foreignObject class="pp-class-graph__label-object"
            x=${label.x} y=${label.y} width=${label.width} height=${label.height}>
            <div xmlns="http://www.w3.org/1999/xhtml" class="pp-class-graph__label-body">${this.renderLabelContent(label.text, label.role)}</div>
        </foreignObject>`);
    }

    private renderCard(card: PlacedCard, template: (cls: ClassGraphClass) => TemplateResult): TemplateResult {
        const highlighted = card.cls.id === this.highlighted;
        const nodeClass = highlighted ? 'pp-class-graph__node pp-class-graph__node--highlighted' : 'pp-class-graph__node';
        const bodyClass = highlighted ? 'pp-class-graph__node-body pp-class-graph__node-body--highlighted' : 'pp-class-graph__node-body';
        // The body takes focus from code only (tabindex -1), when a link pans to it.
        return svg`<foreignObject class=${nodeClass} data-class-id=${card.cls.id}
            x=${card.x} y=${card.y} width=${card.width} height=${card.height}>
            <div xmlns="http://www.w3.org/1999/xhtml" class=${bodyClass} data-class-id=${card.cls.id} tabindex="-1"
                aria-label=${card.cls.name} style="width: ${card.width}px; height: ${card.height}px">${template(card.cls)}</div>
        </foreignObject>`;
    }

    private renderSvg(): TemplateResult {
        const template = classCardTemplate();
        const viewBox = `${this.zoomX ?? 0} ${this.zoomY ?? 0} ${this.zoomW ?? 1} ${this.zoomH ?? 1}`;
        return html`<svg class="pp-class-graph__svg" preserveAspectRatio="xMidYMid meet" viewBox=${viewBox}
            @wheel=${this.onWheel} @mousedown=${this.onMouseDown} @mouseup=${this.onMouseUp}
            @mouseleave=${this.onMouseUp} @mousemove=${this.onMouseMove} @click=${this.onClick}>
            ${this.renderMarkers()}
            <g class="pp-class-graph__edges">${repeat(this.edges, (e) => e.id, (e) => this.renderEdge(e))}</g>
            <g class="pp-class-graph__nodes">${repeat(this.cards, (c) => c.cls.id, (c) => this.renderCard(c, template))}</g>
            <g class="pp-class-graph__labels">${this.edges.map((e) => this.renderLabels(e))}</g>
        </svg>`;
    }

    render() {
        const classes = ['pp-class-graph__canvas'];
        classes.push(`pp-class-graph__canvas--${this.pattern}`);
        return html`<div class=${classes.join(' ')}>
            ${this.phase === 'drawn' ? this.renderSvg() : nothing}
            ${this.phase === 'drawn' ? classGraphLegend(this.legendMarks) : nothing}
            ${this.phase === 'measure' && this.data ? this.renderMeasure(this.data) : nothing}
            ${this.phase === 'error' ? html`<div class="pp-class-graph__error">Error: ${this.error}</div>` : nothing}
        </div>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'pp-class-graph': ClassGraph;
    }
}
