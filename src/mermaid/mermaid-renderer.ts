// Copyright 2023-2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, nothing, PropertyValues} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import mermaid, {type MermaidConfig} from 'mermaid';
import {LightElement} from '../base/light-element.js';
import {roundShapes} from './shapes.js';
import {DIAGRAM_TOKENS, diagramRadius, mermaidConfig, readDiagramTokens, type DiagramTokens} from './diagram-config.js';

/** Fired on window when the page's palette changes, so diagrams redraw in it. */
export const DIAGRAM_THEME_CHANGE = 'pp-diagram-theme-change';

let paletteWatched = false;

// A palette switch changes the tokens a diagram was drawn with. Themes switch
// palettes on the html element (data-pp-palette and data-pp-scheme in
// Printing Press; theme, data-theme or a class elsewhere) or follow the
// system's colour scheme, so both are watched, once for the page.
function watchPalette(): void {
    if (paletteWatched || typeof window === 'undefined') return;
    paletteWatched = true;
    const announce = () => window.dispatchEvent(new CustomEvent(DIAGRAM_THEME_CHANGE));
    new MutationObserver(announce).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-pp-palette', 'data-pp-scheme', 'theme', 'data-theme', 'class'],
    });
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', announce);
}

// The label roles Mermaid's class diagrams draw, and the token each takes.
// Mermaid colours them itself; the token wins.
const LABEL_ROLES: [string, keyof DiagramTokens][] = [
    ['.label-group .label p', 'title'],
    ['.members-group .label p', 'member'],
    ['.methods-group .label p', 'method'],
    ['.annotation-group .label p', 'annotation'],
];

/**
 * `<pp-mermaid-renderer>` draws a Mermaid diagram that the reader can pan and
 * zoom. It renders in light DOM, and every colour, font and corner radius
 * comes from the --pp-diagram-* tokens, so a theme gives diagrams its look
 * with CSS alone.
 */
@customElement('pp-mermaid-renderer')
export class MermaidRenderer extends LightElement {
    @property({type: String}) diagram = '';
    @property({type: Boolean, attribute: 'fit-width'}) fitWidth = true;
    @property({type: Object}) config: Partial<MermaidConfig> = {};

    @state() private loading = false;
    @state() private error: string | null = null;
    @state() private svgContent = '';

    private readonly diagramId = `pp-mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    private svgElement: SVGSVGElement | null = null;
    private renderToken = 0;

    // The view box, read by hosts that fit the diagram to their frame.
    zoomX: number | null = null;
    zoomY: number | null = null;
    zoomW: number | null = null;
    zoomH: number | null = null;
    private initialZoomX = 0;
    private initialZoomY = 0;
    private initialZoomW = 0;
    private initialZoomH = 0;
    private zoomMax = 50000;
    private zoomMin = 50;
    private grabbed = false;
    private isDragging = false;
    private readonly dragThreshold = 5;
    private startX = 0;
    private startY = 0;
    private dragStartViewBoxX = 0;
    private dragStartViewBoxY = 0;

    private readonly onTheme = () => void this.renderDiagram();
    private readonly onWheel = (evt: WheelEvent) => this.wheel(evt);
    private readonly onMouseDown = (evt: MouseEvent) => this.mouseDown(evt);
    private readonly onMouseUp = () => this.mouseUp();
    private readonly onMouseMove = (evt: MouseEvent) => this.mouseMove(evt);

    connectedCallback(): void {
        super.connectedCallback();
        watchPalette();
        window.addEventListener(DIAGRAM_THEME_CHANGE, this.onTheme);
    }

    disconnectedCallback(): void {
        super.disconnectedCallback();
        window.removeEventListener(DIAGRAM_THEME_CHANGE, this.onTheme);
        document.getElementById(this.diagramId)?.remove();
        this.detachZoomHandlers();
    }

    protected updated(changed: PropertyValues): void {
        super.updated(changed);
        if (changed.has('diagram') || changed.has('config')) {
            void this.renderDiagram();
        }
    }

    /** The drawn diagram, or null before it has drawn. */
    get svg(): SVGSVGElement | null {
        return this.svgElement;
    }

    private get container(): HTMLElement | null {
        return this.querySelector('.pp-mermaid__canvas');
    }

    private async renderDiagram(): Promise<void> {
        const token = ++this.renderToken;
        if (!this.diagram) {
            this.svgContent = '';
            this.error = null;
            return;
        }
        this.loading = true;
        this.error = null;
        try {
            // Mermaid sizes each box from its text, measured in the theme's
            // fonts, so it must wait until those fonts have loaded.
            await document.fonts?.ready;
            if (token !== this.renderToken) return;
            const tokens = readDiagramTokens(this);
            mermaid.initialize(mermaidConfig(tokens, {
                flowchart: {useMaxWidth: this.fitWidth, htmlLabels: true, curve: 'linear'},
                ...this.config,
            }));
            await mermaid.parse(this.diagram);
            const {svg} = await mermaid.render(this.diagramId, this.diagram);
            if (token !== this.renderToken) return;
            this.svgContent = svg;
            await this.updateComplete;
            this.postProcess(tokens);
        } catch (error) {
            if (token !== this.renderToken) return;
            console.error('Error rendering mermaid diagram:', error);
            this.error = error instanceof Error ? error.message : 'Unknown error occurred';
        } finally {
            if (token === this.renderToken) this.loading = false;
        }
    }

    /** Applies the tokens Mermaid has no setting for, then fits the view box. */
    private postProcess(tokens: DiagramTokens): void {
        const svg = this.container?.querySelector('svg');
        if (!svg) return;

        roundShapes(svg, diagramRadius(tokens));
        // Each text takes its role's font token, falling back to the diagram
        // font, so a palette or font switch needs no redraw.
        const diagramFont = `var(${DIAGRAM_TOKENS.font})`;
        svg.querySelectorAll<SVGTextElement>('text').forEach((text) => {
            if (text.closest('.actor, [class*="actor"]') || text.classList.contains('actor')) {
                text.style.fontFamily = `var(${DIAGRAM_TOKENS.actorFont}, ${diagramFont})`;
            } else if (text.matches('.messageText')) {
                text.style.fontFamily = `var(${DIAGRAM_TOKENS.messageFont}, ${diagramFont})`;
            } else {
                text.style.fontFamily = diagramFont;
            }
        });
        // A token reference, not a colour, so a palette switch needs no redraw
        // for these, and the theme stays the only place colours live.
        for (const [selector, role] of LABEL_ROLES) {
            svg.querySelectorAll<HTMLElement>(selector).forEach((p) => {
                p.style.color = `var(${DIAGRAM_TOKENS[role]})`;
            });
        }
        // Mermaid draws an empty methods box and a second divider for a class
        // with no methods.
        svg.querySelectorAll<SVGGElement>('.methods-group').forEach((group) => {
            if (!group.querySelector('.label') || group.children.length === 0) group.style.display = 'none';
        });
        svg.querySelectorAll('g.divider').forEach((divider) => {
            const parent = divider.parentElement;
            const methods = parent?.querySelector('.methods-group');
            if (parent && !(methods && methods.children.length > 0)) {
                const dividers = parent.querySelectorAll('.divider');
                if (dividers.length > 1) dividers[dividers.length - 1].remove();
            }
        });

        svg.removeAttribute('width');
        svg.removeAttribute('height');
        svg.removeAttribute('style');
        svg.style.width = '100%';
        svg.style.height = '100%';
        svg.style.maxWidth = 'none';
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        this.svgElement = svg as SVGSVGElement;
        this.setInitialViewBox();
        this.attachZoomHandlers();
    }

    private setInitialViewBox(): void {
        const viewBox = this.svgElement?.getAttribute('viewBox');
        if (!this.svgElement || !viewBox) return;
        const [x, y, width, height] = viewBox.split(' ').map(Number);
        // A little room round the diagram, so it fills its frame.
        const padX = width * 0.06, padY = height * 0.06;
        let nx = x - padX, ny = y - padY, nw = width + padX * 2, nh = height + padY * 2;
        // A diagram smaller than its frame is drawn at its own size, centred,
        // not enlarged: its text stays the size the theme set. The view grows
        // to the frame's size instead.
        const frame = this.svgElement.getBoundingClientRect();
        if (frame.width > 0 && frame.height > 0) {
            const scale = Math.min(frame.width / nw, frame.height / nh);
            if (scale > 1) {
                const fw = frame.width, fh = frame.height;
                nx -= (fw - nw) / 2;
                ny -= (fh - nh) / 2;
                nw = fw;
                nh = fh;
            }
        }
        this.svgElement.setAttribute('viewBox', `${nx} ${ny} ${nw} ${nh}`);
        this.initialZoomX = this.zoomX = nx;
        this.initialZoomY = this.zoomY = ny;
        this.initialZoomW = this.zoomW = nw;
        this.initialZoomH = this.zoomH = nh;
        this.zoomMax = Math.max(nw * 10, 50000);
        this.zoomMin = Math.min(nw * 0.01, 50);
    }

    private attachZoomHandlers(): void {
        const el = this.container;
        if (!el) return;
        this.detachZoomHandlers();
        el.addEventListener('wheel', this.onWheel, {passive: false});
        el.addEventListener('mousedown', this.onMouseDown);
        el.addEventListener('mouseup', this.onMouseUp);
        el.addEventListener('mouseleave', this.onMouseUp);
        el.addEventListener('mousemove', this.onMouseMove);
    }

    private detachZoomHandlers(): void {
        const el = this.container;
        if (!el) return;
        el.removeEventListener('wheel', this.onWheel);
        el.removeEventListener('mousedown', this.onMouseDown);
        el.removeEventListener('mouseup', this.onMouseUp);
        el.removeEventListener('mouseleave', this.onMouseUp);
        el.removeEventListener('mousemove', this.onMouseMove);
    }

    /** Draws the diagram again, with the tokens as they are now. */
    async refresh(): Promise<void> {
        await this.renderDiagram();
    }

    /** The diagram as SVG markup, or null before it has drawn. */
    exportSVG(): string | null {
        return this.svgContent || null;
    }

    /** The diagram as a PNG, or null before it has drawn. */
    async exportPNG(): Promise<Blob | null> {
        if (!this.svgContent || !this.svgElement) return null;
        const viewBox = this.svgElement.viewBox.baseVal;
        const width = viewBox.width || this.initialZoomW || 800;
        const height = viewBox.height || this.initialZoomH || 600;
        return new Promise((resolve) => {
            const img = new Image();
            const done = (blob: Blob | null) => {
                img.onload = img.onerror = null;
                img.src = '';
                resolve(blob);
            };
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) return done(null);
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob(done, 'image/png', 0.95);
            };
            img.onerror = () => done(null);
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(this.svgContent)}`;
        });
    }

    private setViewBox(x: number, y: number, w: number, h: number): void {
        this.svgElement?.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
        this.zoomX = x;
        this.zoomY = y;
        this.zoomW = w;
        this.zoomH = h;
    }

    private zoom(scale: number): void {
        const viewBox = this.svgElement?.getAttribute('viewBox');
        if (!viewBox) return;
        scale = Math.abs(scale) < 0.02 ? Math.sign(scale) * 0.02 : scale;
        const [x, y, width, height] = viewBox.split(' ').map(Number);
        const w2 = width + width * scale, h2 = height + height * scale;
        if (w2 >= this.zoomMax || w2 <= this.zoomMin) return;
        this.setViewBox(x + width / 2 - w2 / 2, y + height / 2 - h2 / 2, w2, h2);
    }

    zoomIn(): void {
        this.zoom(-0.1);
    }

    zoomOut(): void {
        this.zoom(0.1);
    }

    resetZoom(): void {
        if (!this.svgElement) return;
        this.setViewBox(this.initialZoomX, this.initialZoomY, this.initialZoomW, this.initialZoomH);
    }

    private wheel(evt: WheelEvent): void {
        // On a reading page a plain wheel scrolls the page past the diagram;
        // a pinch (which the browser sends with ctrlKey) or Ctrl/Cmd and the
        // wheel zooms it. Opened on its own (a dialog, or full screen) there
        // is no page to scroll, so the wheel zooms.
        const ownView = this.closest("wa-dialog, dialog") !== null || Boolean(document.fullscreenElement);
        if (!ownView && !evt.ctrlKey && !evt.metaKey) return;
        evt.preventDefault();
        const svg = this.svgElement;
        const viewBox = svg?.getAttribute('viewBox');
        if (!svg || !viewBox) return;
        let scale = evt.deltaY / 1000;
        scale = Math.abs(scale) < 0.02 ? 0.02 * Math.sign(evt.deltaY) : scale;
        const pt = new DOMPoint(evt.clientX, evt.clientY).matrixTransform(svg.getScreenCTM()?.inverse());
        const [x, y, width, height] = viewBox.split(' ').map(Number);
        const w2 = width + width * scale, h2 = height + height * scale;
        const x2 = pt.x - ((pt.x - x) / width) * w2;
        const y2 = pt.y - ((pt.y - y) / height) * h2;
        if (w2 >= this.zoomMax || w2 <= this.zoomMin || [x2, y2, w2, h2].some(Number.isNaN)) return;
        requestAnimationFrame(() => this.setViewBox(x2, y2, w2, h2));
    }

    private mouseDown(evt: MouseEvent): void {
        this.grabbed = true;
        if (!this.svgElement) return;
        const viewBox = this.svgElement.viewBox.baseVal;
        this.startX = evt.clientX;
        this.startY = evt.clientY;
        this.dragStartViewBoxX = viewBox.x;
        this.dragStartViewBoxY = viewBox.y;
    }

    private mouseUp(): void {
        this.grabbed = false;
        this.isDragging = false;
    }

    private mouseMove(evt: MouseEvent): void {
        if (!this.grabbed || !this.svgElement) return;
        if (!this.isDragging && Math.hypot(evt.clientX - this.startX, evt.clientY - this.startY) > this.dragThreshold) {
            this.isDragging = true;
        }
        if (!this.isDragging) return;
        requestAnimationFrame(() => {
            const svg = this.svgElement;
            if (!svg) return;
            const viewBox = svg.viewBox.baseVal;
            viewBox.x = this.dragStartViewBoxX - (evt.clientX - this.startX) * (viewBox.width / svg.clientWidth);
            viewBox.y = this.dragStartViewBoxY - (evt.clientY - this.startY) * (viewBox.height / svg.clientHeight);
            this.zoomX = viewBox.x;
            this.zoomY = viewBox.y;
            this.zoomW = viewBox.width;
            this.zoomH = viewBox.height;
        });
    }

    render() {
        return html`
            <div class="pp-mermaid">
                ${this.loading ? html`<div class="pp-mermaid__loading"><wa-spinner></wa-spinner><span>Rendering diagram…</span></div>` : nothing}
                ${this.error ? html`<div class="pp-mermaid__error"><wa-icon name="exclamation-triangle"></wa-icon><span>Error: ${this.error}</span></div>` : nothing}
                <div class="pp-mermaid__canvas" .innerHTML=${this.svgContent}></div>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'pp-mermaid-renderer': MermaidRenderer;
    }
}
