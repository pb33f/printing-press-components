// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeAll, describe, expect, it} from 'vitest';
import {html} from 'lit';
import {
    ExplorerComponent,
    ExplorerNodeClicked,
    registerGraphNodeTemplate,
    type GraphResponse,
} from '../src/explorer/explorer.js';
import {bundlePath, normalizePoints, roundedPath, sectionPoints, straightPath} from '../src/explorer/edge-paths.js';

// jsdom has no ResizeObserver; the explorer only reads sizes from it.
class StubResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

// fakeElkWorker lays the graph out in a row, as ELK would place it, and
// answers the way the layout worker does.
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
                const graph = structuredClone(data.graph);
                graph.children.forEach((child, i) => { child.x = 10 + i * 300; child.y = 20; });
                graph.edges.forEach((edge) => {
                    edge.sections = [{id: `${edge.id}-s`, startPoint: {x: 260, y: 40}, endPoint: {x: 310, y: 40}, bendPoints: [{x: 285, y: 40}, {x: 285, y: 60}]}];
                });
                const event = new MessageEvent('message', {data: {success: true, requestId: data.requestId, graph}});
                for (const l of listeners) typeof l === 'function' ? l(event) : l.handleEvent(event);
            });
        },
    } as unknown as Worker;
}

function sampleGraph(): GraphResponse {
    return {
        nodes: [
            {id: 'a', parentId: '', type: 'schema', label: 'Pet', width: 250, height: 50, instance: {type: 'object', properties: {name: {type: 'string'}}, required: ['name']}},
            {id: 'b', parentId: 'a', type: 'pathItem', label: '/pets/{id}', width: 250, height: 50, instance: {get: {responses: {200: {}}}}, dependency: true},
        ],
        edges: [{id: 'a->b', sources: ['a'], targets: ['b'], ref: '#/paths/pets', dependency: true}],
    };
}

async function drawExplorer(): Promise<ExplorerComponent> {
    const explorer = document.createElement('pp-explorer');
    explorer.embeddedMode = true;
    explorer.povMode = true;
    explorer.povNodeId = 'a';
    document.body.appendChild(explorer);
    explorer.updateGraphResponse(sampleGraph());
    for (let i = 0; i < 50 && !explorer.ready; i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await explorer.updateComplete;
    return explorer;
}

beforeAll(() => {
    (globalThis as any).ResizeObserver ??= StubResizeObserver;
    ExplorerComponent.elkWorkerFactory = fakeElkWorker;
});

afterEach(() => {
    document.body.innerHTML = '';
});

describe('pp-explorer', () => {
    it('renders the graph in light DOM with a class on every part', async () => {
        const explorer = await drawExplorer();
        expect(explorer.shadowRoot).toBeNull();
        expect(explorer.querySelector(':scope > .pp-graph-canvas > svg.pp-graph-svg')).not.toBeNull();
        const cards = explorer.querySelectorAll('.pp-graph-node');
        expect(cards).toHaveLength(2);
        expect(explorer.querySelector('.pp-graph-node--schema .pp-graph-node__header .pp-graph-node__title')?.textContent).toContain('Pet');
        expect(explorer.querySelector('.pp-graph-node--schema .pp-graph-code')?.textContent).toBe('object');
        expect(explorer.querySelector('.pp-graph-node--schema .pp-graph-badge--required')?.textContent).toBe('*1');
        expect(explorer.querySelector('.pp-graph-node--pathItem pp-render-operation-path')).not.toBeNull();
        expect(explorer.querySelector('.pp-graph-node--pathItem pp-http-method')?.getAttribute('method')).toBe('GET');
        expect(explorer.querySelector('.pp-graph-node--pathItem')!.classList.contains('pp-graph-node--dependent')).toBe(true);

        const edge = explorer.querySelector('path.pp-graph-edge')!;
        expect(edge.classList.contains('pp-graph-edge--ref')).toBe(true);
        expect(edge.classList.contains('pp-graph-edge--leaf')).toBe(true);
        expect(edge.classList.contains('pp-graph-edge--dim')).toBe(true);
        const marker = edge.getAttribute('marker-end')!.match(/url\(#(.+)\)/)![1];
        expect(explorer.querySelector(`marker#${marker}`)?.classList.contains('pp-graph-marker--leaf-ref')).toBe(true);
    });

    it('gives each explorer its own marker ids', async () => {
        const first = await drawExplorer();
        const second = await drawExplorer();
        const ids = (el: Element) => [...el.querySelectorAll('marker')].map((m) => m.id);
        expect(ids(first)).toHaveLength(6);
        expect(ids(first).some((id) => ids(second).includes(id))).toBe(false);
    });

    it('sets no colour, border, font, shadow or animation in markup', async () => {
        const explorer = await drawExplorer();
        // Library components inside a card (icons, method tags) are checked by their own tests.
        const own = (el: Element) => !el.closest('wa-icon, pp-model-icon, pp-http-method, pp-render-operation-path');
        const styled = [...explorer.querySelectorAll('[style]')].filter(own);
        expect(styled.length).toBeGreaterThan(0);
        for (const el of styled) {
            const names = el.getAttribute('style')!.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean);
            expect(names.every((name) => name === 'width' || name === 'height'), `style on ${el.className}: ${el.getAttribute('style')}`).toBe(true);
        }
        for (const attr of ['fill', 'stroke', 'color', 'stroke-dasharray', 'stroke-width', 'font-family', 'filter']) {
            expect([...explorer.querySelectorAll(`[${attr}]`)].filter(own), `elements with a ${attr} attribute`).toHaveLength(0);
        }
    });

    it('draws a node with a template a theme registers', async () => {
        const previous = registerGraphNodeTemplate('schema', (view, ctx) => ctx.card(html`<div class="brand-card">${view.label}: ${Object.keys(view.instance.properties).length}</div>`));
        try {
            const explorer = await drawExplorer();
            const custom = explorer.querySelector('.pp-graph-node--schema .brand-card');
            expect(custom?.textContent).toBe('Pet: 1');
            expect(explorer.querySelector('.pp-graph-node--schema .pp-graph-node__header')).toBeNull();
            // Kinds with no new template keep the default.
            expect(explorer.querySelector('.pp-graph-node--pathItem .pp-graph-node__header')).not.toBeNull();
        } finally {
            registerGraphNodeTemplate('schema', previous!);
        }
    });

    it('sends explorerNodeClicked with the node id when a card is clicked', async () => {
        const explorer = await drawExplorer();
        const seen: string[] = [];
        explorer.addEventListener(ExplorerNodeClicked, (e) => seen.push((e as CustomEvent<{nodeId: string}>).detail.nodeId));
        (explorer.querySelector('.pp-graph-node--pathItem') as HTMLElement).click();
        expect(seen).toEqual(['b']);
    });
});

describe('edge paths', () => {
    it('keeps bend points, without repeats or points mid-run', () => {
        const section = {startPoint: {x: 0, y: 0}, endPoint: {x: 10, y: 10}, bendPoints: [{x: 0, y: 10}, {x: 0, y: 10}, {x: 5, y: 10}]};
        expect(sectionPoints(section, true)).toEqual([{x: 0, y: 0}, {x: 0, y: 10}, {x: 10, y: 10}]);
        expect(sectionPoints(section, false)).toEqual([{x: 0, y: 0}, {x: 10, y: 10}]);
        expect(normalizePoints([{x: 0, y: 0}, {x: 0, y: 10}, {x: 0, y: 20}, {x: 10, y: 20}])).toEqual([{x: 0, y: 0}, {x: 0, y: 20}, {x: 10, y: 20}]);
    });

    it('draws straight and rounded paths', () => {
        const points = [{x: 0, y: 0}, {x: 0, y: 20}, {x: 20, y: 20}];
        expect(straightPath(points)).toBe('M 0 0 L 0 20 L 20 20');
        expect(roundedPath(points, 8)).toBe('M 0 0 L 0 12 A 8 8 0 0 0 8 20 L 20 20');
    });

    it('draws the same bundle curve d3 does', () => {
        // Expected values from d3-shape: line().curve(curveBundle.beta(1)).
        expect(bundlePath([{x: 0, y: 0}, {x: 10, y: 10}])).toBe('M0,0L10,10');
        expect(bundlePath([{x: 0, y: 0}, {x: 0, y: 20}, {x: 20, y: 20}]))
            .toBe('M0,0L0,3.333C0,6.667,0,13.333,3.333,16.667C6.667,20,13.333,20,16.667,20L20,20');
        expect(bundlePath([{x: 0, y: 0}, {x: 0, y: 20}, {x: 20, y: 20}, {x: 20, y: 47.3}]))
            .toBe('M0,0L0,3.333C0,6.667,0,13.333,3.333,16.667C6.667,20,13.333,20,16.667,24.55C20,29.1,20,38.2,20,42.75L20,47.3');
    });
});
