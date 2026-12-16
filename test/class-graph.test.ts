// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {html} from 'lit';
import {
    CLASS_GRAPH_DRAWN,
    CLASS_GRAPH_FOCUS,
    CLASS_CARD_LINK_ARROW,
    CLASS_RELATION_STYLES,
    ClassGraph,
    classDiagramRenderer,
    defaultClassCardTemplate,
    registerClassCardTemplate,
    type ClassGraphData,
    type ClassRelationKind,
} from '../src/class-graph/class-graph.js';

// The ResizeObserver stub keeps its callbacks, so a test can say the graph was shown.
const resizeCallbacks: ResizeObserverCallback[] = [];
class StubResizeObserver {
    constructor(callback: ResizeObserverCallback) { resizeCallbacks.push(callback); }
    observe() {}
    unobserve() {}
    disconnect() {}
}

// fakeElkWorker places the classes on a diagonal and runs each edge straight
// from its source to its target, as ELK would answer. A down layout comes back
// tall and a right one wide; a right layout is moved far right, so a test can
// tell which one was drawn.
function fakeElkWorker(): Worker {
    const listeners = new Set<EventListenerOrEventListenerObject>();
    return {
        onerror: null,
        onmessage: null,
        addEventListener: (type: string, l: EventListenerOrEventListenerObject) => { if (type === 'message') listeners.add(l); },
        removeEventListener: (_type: string, l: EventListenerOrEventListenerObject) => { listeners.delete(l); },
        terminate: () => listeners.clear(),
        postMessage(data: {requestId: number; graph: {children: any[]; edges: any[]}}) {
            queueMicrotask(() => {
                const graph = structuredClone(data.graph) as any;
                const right = graph.layoutOptions['elk.direction'] === 'RIGHT';
                Object.assign(graph, right ? {width: 1200, height: 600} : {width: 600, height: 1200});
                const at = new Map<string, any>();
                graph.children.forEach((child: any, i: number) => { child.x = i * 300 + (right ? 10000 : 0); child.y = i * 200; at.set(child.id, child); });
                graph.edges.forEach((edge: any) => {
                    const s = at.get(edge.sources[0]);
                    const t = at.get(edge.targets[0]);
                    edge.sections = [{id: `${edge.id}-s`, startPoint: {x: s.x + 50, y: s.y + s.height}, endPoint: {x: s.x + 50, y: t.y}}];
                    edge.labels?.forEach((label: any, j: number) => { label.x = s.x + 60; label.y = s.y + s.height + 20 + j * 20; });
                });
                const event = new MessageEvent('message', {data: {success: true, requestId: data.requestId, graph}});
                for (const l of listeners) typeof l === 'function' ? l(event) : l.handleEvent(event);
            });
        },
    } as unknown as Worker;
}

// jsdom has no layout. Cards measure by their row count, labels by their text.
function estimate(element: HTMLElement) {
    if (element.classList.contains('pp-class-graph__measure-label')) {
        return {width: (element.textContent ?? '').trim().length * 7 + 14, height: 18};
    }
    const rows = element.querySelectorAll('.pp-class-card__member, .pp-class-card__more, .pp-class-card__annotation').length;
    return {width: 220, height: 34 + rows * 22};
}

function sampleData(): ClassGraphData {
    return {
        classes: [
            {id: 'Pet', name: 'Pet', annotations: ['object'], properties: [
                {name: 'id', type: 'string', visibility: '+'},
                {name: 'owner', type: 'Owner?', visibility: '+'},
            ], moreProperties: 3},
            {id: 'Owner', name: 'Owner', properties: [{name: 'name', type: 'string', visibility: '+'}]},
            {id: 'Animal', name: 'Animal', kind: 'interface', annotations: ['interface']},
        ],
        relations: [
            {source: 'Pet', target: 'Owner', kind: 'composition', label: 'owner', cardinality: '0..1'},
            {source: 'Animal', target: 'Pet', kind: 'inheritance'},
            {source: 'Pet', target: 'Missing', kind: 'association'},
        ],
    };
}

async function drawGraph(data: ClassGraphData = sampleData()): Promise<ClassGraph> {
    const graph = document.createElement('pp-class-graph');
    const drawn = new Promise((resolve) => graph.addEventListener(CLASS_GRAPH_DRAWN, resolve, {once: true}));
    document.body.appendChild(graph);
    graph.data = data;
    await drawn;
    return graph;
}

// pathStart reads the first point of a path's data.
function pathStart(d: string): [number, number] {
    const m = d.match(/^M\s*([-\d.]+)[ ,]([-\d.]+)/)!;
    return [Number(m[1]), Number(m[2])];
}

const originalMeasure = ClassGraph.measure;

beforeAll(() => {
    (globalThis as any).ResizeObserver = StubResizeObserver;
    ClassGraph.elkWorkerFactory = fakeElkWorker;
});

beforeEach(() => {
    ClassGraph.measure = estimate;
});

afterEach(() => {
    document.body.innerHTML = '';
    resizeCallbacks.length = 0;
    ClassGraph.measure = originalMeasure;
});

describe('pp-class-graph', () => {
    it('renders cards and relation lines in light DOM from typed data', async () => {
        const graph = await drawGraph();
        expect(graph.shadowRoot).toBeNull();
        expect(graph.querySelector(':scope > .pp-class-graph__canvas > svg.pp-class-graph__svg')).toBe(graph.svg);
        expect(graph.querySelector('.pp-class-graph__measure'), 'the measuring layer is gone once drawn').toBeNull();

        // Missing is named by a relation but not defined: it gets a plain card, as in Mermaid.
        const cards = graph.querySelectorAll('foreignObject.pp-class-graph__node .pp-class-card');
        expect(cards).toHaveLength(4);
        expect(graph.querySelector('[data-class-id="Missing"] .pp-class-card__name')?.textContent).toBe('Missing');
        const pet = graph.querySelector('foreignObject[data-class-id="Pet"]')!;
        expect(pet.getAttribute('width')).toBe('220');
        expect(pet.querySelector('.pp-class-card__annotation')?.textContent).toBe('object'); // the «» marks come from CSS, so a theme can drop them
        expect(pet.querySelector('.pp-class-card__name')?.textContent).toBe('Pet');
        const row = pet.querySelector('.pp-class-card__member--property')!;
        expect(row.querySelector('.pp-class-card__visibility')?.textContent).toBe('+');
        expect(row.querySelector('.pp-class-card__member-name')?.textContent).toBe('id');
        expect(row.querySelector('.pp-class-card__member-type')?.textContent).toBe('string');
        expect(pet.querySelector('.pp-class-card__more')?.textContent).toBe('+3 more properties');
        expect(graph.querySelector('[data-class-id="Animal"] .pp-class-card')!.classList.contains('pp-class-card--interface')).toBe(true);

        expect(graph.querySelectorAll('path.pp-class-graph__edge')).toHaveLength(3);
        const labels = [...graph.querySelectorAll('.pp-class-graph__label')].map((l) => [l.className, l.textContent]);
        expect(labels).toEqual([
            ['pp-class-graph__label pp-class-graph__label--label', 'owner'],
            ['pp-class-graph__label pp-class-graph__label--cardinality', '0..1'],
        ]);
    });

    it('draws each relation with its UML marker, at the end Mermaid puts it', async () => {
        const kinds = Object.keys(CLASS_RELATION_STYLES) as ClassRelationKind[];
        const data: ClassGraphData = {
            classes: kinds.flatMap((kind) => [{id: `${kind}A`, name: 'A'}, {id: `${kind}B`, name: 'B'}]),
            relations: kinds.map((kind) => ({source: `${kind}A`, target: `${kind}B`, kind})),
        };
        const graph = await drawGraph(data);
        const expected: Record<ClassRelationKind, [string, 'start' | 'end', boolean]> = {
            inheritance: ['triangle', 'start', false],
            realization: ['triangle', 'end', true],
            composition: ['diamond-filled', 'start', false],
            aggregation: ['diamond-hollow', 'start', false],
            association: ['arrow', 'end', false],
            dependency: ['arrow', 'end', true],
            negation: ['cross', 'end', true],
        };
        for (const kind of kinds) {
            const edge = graph.querySelector(`path.pp-class-graph__edge--${kind}`)!;
            const [shape, end, dashed] = expected[kind];
            const other = end === 'start' ? 'end' : 'start';
            expect(edge.hasAttribute(`marker-${other}`), `${kind} has one marker`).toBe(false);
            const id = edge.getAttribute(`marker-${end}`)!.match(/url\(#(.+)\)/)![1];
            const marker = graph.querySelector(`marker#${id}`)!;
            expect(marker.classList.contains(`pp-class-graph__marker--${shape}`), `${kind} ends in a ${shape}`).toBe(true);
            expect(edge.classList.contains('pp-class-graph__edge--dashed'), `${kind} dashed`).toBe(dashed);
        }
    });

    it('stops a line short of a marker with a body, so the marker is not crossed', async () => {
        const graph = await drawGraph();
        // Inheritance: the triangle sits at the source. Animal is at 600,400
        // and 56 tall; the line leaves its bottom and runs up to Pet.
        const d = graph.querySelector('path.pp-class-graph__edge--inheritance')!.getAttribute('d')!;
        expect(pathStart(d)).toEqual([650, 456 - 12]);
    });

    it('gives each graph its own marker ids', async () => {
        const first = await drawGraph();
        const second = await drawGraph();
        const ids = (el: Element) => [...el.querySelectorAll('marker')].map((m) => m.id);
        expect(ids(first)).toHaveLength(5);
        expect(ids(first).some((id) => ids(second).includes(id))).toBe(false);
    });

    it('sets no colour, border, font or shadow in markup', async () => {
        const graph = await drawGraph();
        const styled = [...graph.querySelectorAll('[style]')];
        expect(styled.length).toBeGreaterThan(0);
        for (const el of styled) {
            const names = el.getAttribute('style')!.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean);
            expect(names.every((name) => name === 'width' || name === 'height'), `style on ${el.className}: ${el.getAttribute('style')}`).toBe(true);
        }
        for (const attr of ['fill', 'stroke', 'color', 'stroke-dasharray', 'stroke-width', 'font-family', 'filter']) {
            expect(graph.querySelectorAll(`[${attr}]`), `elements with a ${attr} attribute`).toHaveLength(0);
        }
    });

    it('draws cards with a template a theme registers, at the size it measures', async () => {
        const previous = registerClassCardTemplate((cls) => html`<article class="brand-card">${cls.name} ${defaultClassCardTemplate(cls)}</article>`);
        ClassGraph.measure = (el) => (el.querySelector('.brand-card') ? {width: 300, height: 90} : estimate(el));
        try {
            const graph = await drawGraph();
            const card = graph.querySelector('foreignObject[data-class-id="Owner"]')!;
            expect(card.querySelector('.brand-card .pp-class-card__name')?.textContent).toBe('Owner');
            expect(card.getAttribute('width')).toBe('300');
            expect(card.getAttribute('height')).toBe('90');
        } finally {
            registerClassCardTemplate(previous);
        }
    });

    it('zooms, pans back and fits like the Mermaid renderer', async () => {
        const graph = await drawGraph();
        // jsdom has no viewBox.baseVal, so the attribute is read.
        const box = () => {
            const [x, y, width, height] = graph.svg!.getAttribute('viewBox')!.split(' ').map(Number);
            return {x, y, width, height};
        };
        const fitted = {x: box().x, width: box().width};
        expect(graph.zoomW).toBe(fitted.width);
        graph.zoomIn();
        expect(graph.zoomW).toBeCloseTo(fitted.width * 0.9);
        expect(box().width).toBeCloseTo(graph.zoomW!);
        graph.zoomOut();
        graph.zoomOut();
        expect(graph.zoomW).toBeGreaterThan(fitted.width);
        graph.resetZoom();
        expect(box().width).toBe(fitted.width);
        expect(box().x).toBe(fitted.x);
    });

    it('lays out down, unless right fits the frame clearly larger', async () => {
        const inFrame = async (width: number, height: number) => {
            const graph = document.createElement('pp-class-graph');
            Object.defineProperty(graph, 'offsetWidth', {value: width, configurable: true});
            Object.defineProperty(graph, 'offsetHeight', {value: height, configurable: true});
            const drawn = new Promise((resolve) => graph.addEventListener(CLASS_GRAPH_DRAWN, resolve, {once: true}));
            document.body.appendChild(graph);
            graph.data = sampleData();
            await drawn;
            return Number(graph.querySelector('foreignObject[data-class-id="Pet"]')!.getAttribute('x'));
        };
        expect(await inFrame(1000, 600), 'a wide frame takes the right layout').toBe(10000);
        expect(await inFrame(600, 1000), 'a tall frame keeps down').toBe(0);
        expect(await inFrame(800, 800), 'a tie keeps down').toBe(0);
    });

    it('waits while hidden, and lays out once it is shown', async () => {
        let shown = false;
        ClassGraph.measure = (el) => (shown ? estimate(el) : {width: 0, height: 0});
        const graph = document.createElement('pp-class-graph');
        let drawn = false;
        graph.addEventListener(CLASS_GRAPH_DRAWN, () => { drawn = true; });
        document.body.appendChild(graph);
        graph.data = sampleData();
        await graph.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(drawn).toBe(false);
        expect(graph.querySelector('.pp-class-graph__measure')).not.toBeNull();

        shown = true;
        Object.defineProperty(graph, 'offsetWidth', {value: 800, configurable: true});
        for (const callback of resizeCallbacks) callback([], {} as ResizeObserver);
        for (let i = 0; i < 50 && !drawn; i++) await new Promise((resolve) => setTimeout(resolve, 5));
        expect(drawn).toBe(true);
        expect(graph.querySelectorAll('.pp-class-card')).toHaveLength(4);
    });
});

// structuredData is a diagram with the row facts a current server sends.
function structuredData(): ClassGraphData {
    return {
        classes: [
            {id: 'Account', name: 'Account', annotations: ['object'], properties: [
                {name: 'id', type: 'string', visibility: '#', presence: 'required', format: 'uuid', readOnly: true},
                {name: 'status', type: 'string', visibility: '#', presence: 'required', enum: ['active', 'archived']},
                {name: 'tier', type: 'string', visibility: '+', presence: 'optional', enum: ['a', 'b', 'c', 'd', 'e']},
                {name: 'website', type: 'string', visibility: '+', presence: 'optional', format: 'uri', nullable: true},
                {name: 'secret', type: 'string', visibility: '~', presence: 'optional', writeOnly: true},
                {name: 'legacy', type: 'integer', visibility: '+', presence: 'optional', deprecated: true},
                {name: 'kind', type: 'string', visibility: '#', presence: 'required', discriminator: true},
                {name: 'identities', type: 'Identity[]', visibility: '#', presence: 'required', array: true, ref: 'Identity'},
                {name: 'source', type: 'Identity | string', visibility: '+', presence: 'optional',
                    variants: [{type: 'Identity', ref: 'Identity'}, {type: 'string'}]},
            ]},
            {id: 'Identity', name: 'Identity', properties: [{name: 'name', type: 'string', visibility: '+', presence: 'optional'}],
                methods: [{name: 'resolve', type: 'Account', visibility: '+', parameters: ''}]},
        ],
        relations: [{source: 'Account', target: 'Identity', kind: 'composition', label: 'identities'}],
    };
}

function rowNamed(graph: Element, cls: string, name: string): Element {
    const rows = [...graph.querySelectorAll(`foreignObject[data-class-id="${cls}"] .pp-class-card__member`)];
    const row = rows.find((r) => r.querySelector('.pp-class-card__member-name')?.textContent === name);
    expect(row, `${cls}.${name} row`).toBeTruthy();
    return row!;
}

const chipTexts = (row: Element) => [...row.querySelectorAll('.pp-class-card__chip')].map((c) => c.textContent);

// cssRules reads every rule in a stylesheet, inside @media blocks too, as
// selector and declarations. It is enough for components.css.
function cssRules(css: string): {selector: string; decls: Map<string, string>}[] {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const out: {selector: string; decls: Map<string, string>}[] = [];
    const walk = (src: string) => {
        let i = 0;
        while (i < src.length) {
            const open = src.indexOf('{', i);
            if (open < 0) break;
            const head = src.slice(i, open).trim();
            let depth = 1, j = open + 1;
            while (j < src.length && depth > 0) {
                if (src[j] === '{') depth++;
                else if (src[j] === '}') depth--;
                j++;
            }
            const body = src.slice(open + 1, j - 1);
            if (head.startsWith('@media') || head.startsWith('@supports')) walk(body);
            else if (!head.startsWith('@')) {
                const decls = new Map<string, string>();
                for (const d of body.split(';')) {
                    const k = d.indexOf(':');
                    if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim());
                }
                out.push({selector: head, decls});
            }
            i = j;
        }
    };
    walk(text);
    return out;
}

describe('class card rows', () => {
    it('starts a property with a dot: filled when required, a ring when optional', async () => {
        const graph = await drawGraph(structuredData());
        const id = rowNamed(graph, 'Account', 'id');
        expect(id.classList.contains('pp-class-card__member--required')).toBe(true);
        expect(id.querySelector('.pp-class-card__presence--required')?.getAttribute('aria-label')).toBe('required');
        expect(id.querySelector('.pp-class-card__visibility'), 'the dot replaces the # mark').toBeNull();
        const website = rowNamed(graph, 'Account', 'website');
        expect(website.classList.contains('pp-class-card__member--optional')).toBe(true);
        expect(website.querySelector('.pp-class-card__presence--optional')).not.toBeNull();
        expect(website.querySelector('.pp-class-card__member-type')?.textContent, 'no ? mark on the type').toBe('string');
        // a method has no presence, so it keeps its visibility mark
        const method = graph.querySelector('[data-class-id="Identity"] .pp-class-card__member--method')!;
        expect(method.querySelector('.pp-class-card__presence')).toBeNull();
        expect(method.querySelector('.pp-class-card__visibility')?.textContent).toBe('+');
    });

    it('keeps the visibility mark for data with no presence, as an older server sends', async () => {
        const graph = await drawGraph();
        const row = graph.querySelector('[data-class-id="Pet"] .pp-class-card__member--property')!;
        expect(row.querySelector('.pp-class-card__presence')).toBeNull();
        expect(row.querySelector('.pp-class-card__visibility')?.textContent).toBe('+');
        expect(graph.querySelector('.pp-class-graph__legend'), 'no marks, no legend').toBeNull();
    });

    it('puts format, enum and flags in chips after the name, not in it', async () => {
        const graph = await drawGraph(structuredData());
        const id = rowNamed(graph, 'Account', 'id');
        expect(chipTexts(id)).toEqual(['uuid', 'read-only']);
        expect(id.querySelector('.pp-class-card__chip--format')?.getAttribute('title')).toBe('format: uuid');
        expect(chipTexts(rowNamed(graph, 'Account', 'status'))).toEqual(['active \u00b7 archived']);
        const tier = rowNamed(graph, 'Account', 'tier').querySelector('.pp-class-card__chip--enum')!;
        expect(tier.textContent, 'many values: the first few and a count').toBe('a \u00b7 b \u00b7 c +2');
        expect(tier.getAttribute('title')).toBe('enum: a, b, c, d, e');
        expect(chipTexts(rowNamed(graph, 'Account', 'website'))).toEqual(['uri', 'nullable']);
        expect(chipTexts(rowNamed(graph, 'Account', 'secret'))).toEqual(['write-only']);
        expect(chipTexts(rowNamed(graph, 'Account', 'kind'))).toEqual(['discriminator']);
        const legacy = rowNamed(graph, 'Account', 'legacy');
        expect(chipTexts(legacy)).toEqual(['deprecated']);
        expect(legacy.classList.contains('pp-class-card__member--deprecated'), 'the name is struck through').toBe(true);
        expect(rowNamed(graph, 'Account', 'status').querySelector('.pp-class-card__member-name')?.textContent).toBe('status');
    });

    it('links a type that names a class, with an arrow, as a keyboard button', async () => {
        const graph = await drawGraph(structuredData());
        const identities = rowNamed(graph, 'Account', 'identities');
        const link = identities.querySelector('.pp-class-card__type-link') as HTMLButtonElement;
        expect(link.tagName).toBe('BUTTON');
        expect(link.type).toBe('button');
        expect(link.tabIndex).toBe(0);
        expect(link.dataset.ref).toBe('Identity');
        expect(link.textContent).toBe(`Identity[]${CLASS_CARD_LINK_ARROW}`);
        expect(identities.querySelector('.pp-class-card__member-type--linked')).not.toBeNull();
        // a plain type is no link
        expect(rowNamed(graph, 'Account', 'id').querySelector('.pp-class-card__type-link')).toBeNull();
        // a union links each variant that names a class
        const source = rowNamed(graph, 'Account', 'source');
        expect([...source.querySelectorAll('.pp-class-card__type-link')].map((l) => (l as HTMLElement).dataset.ref)).toEqual(['Identity']);
        expect(source.querySelector('.pp-class-card__member-type')?.textContent).toBe(`Identity${CLASS_CARD_LINK_ARROW} | string`);
    });

    it('pans to and highlights the class a link names, and moves focus there', async () => {
        const graph = await drawGraph(structuredData());
        graph.zoomIn();
        const width = graph.zoomW!;
        const focused = new Promise<CustomEvent>((resolve) => graph.addEventListener(CLASS_GRAPH_FOCUS, (e) => resolve(e as CustomEvent), {once: true}));
        (rowNamed(graph, 'Account', 'identities').querySelector('.pp-class-card__type-link') as HTMLElement).click();
        expect((await focused).detail).toEqual({id: 'Identity'});
        await graph.updateComplete;

        // Identity is the second card: at 300,200, 220 wide and 56 tall.
        const target = graph.querySelector('foreignObject[data-class-id="Identity"]')!;
        const cx = Number(target.getAttribute('x')) + Number(target.getAttribute('width')) / 2;
        const cy = Number(target.getAttribute('y')) + Number(target.getAttribute('height')) / 2;
        expect(graph.zoomX! + graph.zoomW! / 2).toBeCloseTo(cx);
        expect(graph.zoomY! + graph.zoomH! / 2).toBeCloseTo(cy);
        expect(graph.zoomW, 'the zoom is kept').toBeCloseTo(width);
        const body = target.querySelector('.pp-class-graph__node-body')!;
        expect(body.classList.contains('pp-class-graph__node-body--highlighted')).toBe(true);
        expect(target.classList.contains('pp-class-graph__node--highlighted')).toBe(true);
        expect(graph.querySelectorAll('.pp-class-graph__node-body--highlighted')).toHaveLength(1);
        expect(document.activeElement).toBe(body);

        expect(graph.focusClass('Nowhere'), 'a class the graph did not draw').toBe(false);
    });

    it('does not follow a link at the end of a drag', async () => {
        const graph = await drawGraph(structuredData());
        const before = graph.zoomX;
        const svgEl = graph.svg!;
        const link = rowNamed(graph, 'Account', 'identities').querySelector('.pp-class-card__type-link') as HTMLElement;
        link.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, clientX: 0, clientY: 0}));
        svgEl.dispatchEvent(new MouseEvent('mousemove', {bubbles: true, clientX: 40, clientY: 0}));
        link.dispatchEvent(new MouseEvent('mouseup', {bubbles: true, clientX: 40, clientY: 0}));
        const dragged = graph.zoomX;
        expect(dragged).not.toBe(before);
        link.click();
        await graph.updateComplete;
        expect(graph.zoomX).toBe(dragged);
        expect(graph.querySelector('.pp-class-graph__node-body--highlighted')).toBeNull();
    });

    it('draws one legend for the diagram, with the marks it uses', async () => {
        const graph = await drawGraph(structuredData());
        const legends = graph.querySelectorAll('.pp-class-graph__legend');
        expect(legends).toHaveLength(1);
        expect(legends[0].parentElement?.classList.contains('pp-class-graph__canvas'), 'outside the SVG, so it does not zoom').toBe(true);
        expect(graph.querySelectorAll('.pp-class-card .pp-class-graph__legend')).toHaveLength(0);
        const items = [...legends[0].querySelectorAll('.pp-class-graph__legend-item')].map((i) => i.textContent?.trim());
        expect(items).toEqual(['required', 'optional', `${CLASS_CARD_LINK_ARROW}links to class`]);
        expect(legends[0].querySelector('.pp-class-card__presence--required')).not.toBeNull();
        expect(legends[0].querySelector('.pp-class-card__presence--optional')).not.toBeNull();
    });

    it('sets no colour, border or font in the row markup', async () => {
        const graph = await drawGraph(structuredData());
        for (const el of graph.querySelectorAll('[style]')) {
            const names = el.getAttribute('style')!.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean);
            expect(names.every((name) => name === 'width' || name === 'height'), `style on ${el.className}`).toBe(true);
        }
        for (const attr of ['fill', 'stroke', 'color', 'font-family', 'font-size', 'bgcolor']) {
            expect(graph.querySelectorAll(`[${attr}]`), `elements with a ${attr} attribute`).toHaveLength(0);
        }
    });
});

describe('one font per row', () => {
    const rules = cssRules(readFileSync(resolve(process.cwd(), 'styles/components.css'), 'utf8'));
    const rowText = ['.pp-class-card__member-name', '.pp-class-card__member-type', '.pp-class-card__type-link',
        '.pp-class-card__link-arrow', '.pp-class-card__type-sep', '.pp-class-card__type-part'];
    const fontProps = ['font-family', 'font-size', 'line-height', 'font-weight', 'font'];

    it('sets the font of the name, type and link in one rule, from the member tokens', () => {
        const shared = rules.filter((r) => rowText.every((c) => r.selector.includes(c)));
        expect(shared, 'one rule names every text run in a row').toHaveLength(1);
        const decls = shared[0].decls;
        expect(decls.get('font-family')).toBe('var(--pp-class-card-member-font, var(--pp-diagram-font))');
        expect(decls.get('font-size')).toBe('var(--pp-class-card-member-size, var(--pp-diagram-font-size))');
        expect(decls.get('line-height')).toBe('var(--pp-class-card-member-line-height)');
        expect(decls.get('font-weight')).toBe('var(--pp-class-card-member-weight, normal)');
    });

    it('has no other rule that gives one of them its own font', () => {
        for (const rule of rules) {
            if (rowText.every((c) => rule.selector.includes(c))) continue;
            if (!rowText.some((c) => rule.selector.includes(c))) continue;
            for (const prop of fontProps) {
                expect(rule.decls.has(prop), `${rule.selector} sets ${prop}`).toBe(false);
            }
        }
    });

    it('sets no colour in the class graph rules except through a token', () => {
        for (const rule of rules.filter((r) => /pp-class-(card|graph)/.test(r.selector))) {
            for (const [prop, value] of rule.decls) {
                if (!/color|background|border|outline|shadow|fill|stroke/.test(prop) || prop.startsWith('--')) continue;
                expect(/#[0-9a-f]{3,8}\b|rgb|hsl/i.test(value), `${rule.selector} ${prop}: ${value}`).toBe(false);
            }
        }
    });
});

describe('class diagram renderer token', () => {
    it('is mermaid unless the theme says cards', () => {
        const el = document.createElement('div');
        document.body.appendChild(el);
        expect(classDiagramRenderer(el)).toBe('mermaid');
        el.style.setProperty('--pp-class-diagram', ' cards ');
        expect(classDiagramRenderer(el)).toBe('cards');
        el.style.setProperty('--pp-class-diagram', 'svg');
        expect(classDiagramRenderer(el)).toBe('mermaid');
    });
});

// On a reading page a plain wheel scrolls the page past the graph; in the
// expanded view (a dialog) there is no page to scroll, so the wheel zooms.
describe('class graph wheel', () => {
    const wheel = (graph: ClassGraph, init: WheelEventInit = {}) => {
        const event = new WheelEvent('wheel', {deltaY: -100, cancelable: true, ...init});
        (graph as unknown as {onWheel(e: WheelEvent): void}).onWheel(event);
        return event.defaultPrevented;
    };

    it('leaves a plain wheel to the page when inline', () => {
        const graph = document.createElement('pp-class-graph') as ClassGraph;
        document.body.append(graph);
        expect(wheel(graph)).toBe(false);
        expect(wheel(graph, {ctrlKey: true})).toBe(true);
        graph.remove();
    });

    it('zooms on a plain wheel inside a dialog', () => {
        const dialog = document.createElement('wa-dialog');
        const graph = document.createElement('pp-class-graph') as ClassGraph;
        dialog.append(graph);
        document.body.append(dialog);
        expect(wheel(graph)).toBe(true);
        dialog.remove();
    });
});
