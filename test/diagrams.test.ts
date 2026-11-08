// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {diagramRadius, mermaidThemeVariables, type DiagramTokens} from '../src/mermaid/diagram-config.js';
import {pathBounds, roundShapes} from '../src/mermaid/shapes.js';

function tokens(overrides: Partial<DiagramTokens> = {}): DiagramTokens {
    return {
        font: 'Geist Mono', fontSize: '13px', background: '#101010',
        fill: '#202020', fill2: '#303030', fill3: '#404040',
        border: '#505050', border2: '#606060', border3: '#707070',
        line: '#808080', text: '#f0f0f0', text2: '#a0a0a0', classText: '#e0e0e0',
        title: '#ffffff', member: '#c0c0c0', annotation: '#909090', method: '#b0b0b0',
        note: '#ffaa00', radius: '8px',
        series1: '#111111', series2: '#222222', series3: '#333333', series4: '#444444', series5: '#555555',
        ...overrides,
    };
}

describe('diagram tokens', () => {
    it('take every Mermaid colour and the font from the tokens', () => {
        const vars = mermaidThemeVariables(tokens());
        expect(vars.mainBkg).toBe('#202020');
        expect(vars.nodeBorder).toBe('#505050');
        expect(vars.lineColor).toBe('#808080');
        expect(vars.classText).toBe('#e0e0e0');
        expect(vars.clusterBorder).toBe('#ffaa00');
        expect(vars.fontFamily).toBe('Geist Mono');
        expect(vars.darkMode).toBe(true);
        expect(vars.pie6).toBe('#111111');
    });

    it('read the corner radius, with no radius as square', () => {
        expect(diagramRadius(tokens())).toBe(8);
        expect(diagramRadius(tokens({radius: '0px'}))).toBe(0);
        expect(diagramRadius(tokens({radius: ''}))).toBe(0);
    });
});

describe('diagram shapes', () => {
    const svgNS = 'http://www.w3.org/2000/svg';

    function classNode(d: string): SVGSVGElement {
        const svg = document.createElementNS(svgNS, 'svg') as SVGSVGElement;
        svg.innerHTML = `<g class="node"><g class="basic label-container outer-path"><path d="${d}"></path></g><rect width="10" height="10"></rect></g>`;
        return svg;
    }

    it('finds the bounds of a path from its data', () => {
        expect(pathBounds('M-10 -5 L10 -5 L10 5 L-10 5')).toEqual({x: -10, y: -5, width: 20, height: 10});
    });

    it('rounds a class box and its rectangles to the radius, without layout', () => {
        const svg = classNode('M-100 -50 L100 -50 L100 50 L-100 50');
        roundShapes(svg, 8);
        expect(svg.querySelector('path')!.getAttribute('d')).toBe(
            'M-92 -50H92A8 8 0 0 1 100 -42V42A8 8 0 0 1 92 50H-92A8 8 0 0 1 -100 42V-42A8 8 0 0 1 -92 -50Z');
        expect(svg.querySelector('rect')!.getAttribute('rx')).toBe('8');
    });

    it('leaves shapes square at radius 0', () => {
        const svg = classNode('M-100 -50 L100 -50 L100 50 L-100 50');
        roundShapes(svg, 0);
        expect(svg.querySelector('path')!.getAttribute('d')).toBe('M-100 -50 L100 -50 L100 50 L-100 50');
        expect(svg.querySelector('rect')!.getAttribute('rx')).toBe('0');
    });
});
