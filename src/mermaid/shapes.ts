// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/**
 * Gives node and cluster shapes the theme's corner radius. Rectangles take
 * rx and ry. A class box is drawn as paths (a fill and a stroke), so each
 * outline is redrawn as a rounded rectangle over the same bounds. The bounds
 * come from the path data, not from layout, because a diagram can draw while
 * its panel is hidden. A radius of 0 leaves shapes square.
 */
export function roundShapes(svg: SVGSVGElement | Element, radius: number): void {
    svg.querySelectorAll<SVGRectElement>('g.node rect, g.cluster rect, rect.basic, rect.actor, rect.note').forEach((rect) => {
        rect.setAttribute('rx', String(radius));
        rect.setAttribute('ry', String(radius));
    });
    if (radius <= 0) return;
    svg.querySelectorAll<SVGPathElement>('g.node > path, g.node > g.label-container > path, g.node > g.outer-path > path').forEach((outline) => {
        const box = pathBounds(outline.getAttribute('d') ?? '');
        if (!box || box.width < 4 || box.height < 4) return;
        outline.setAttribute('d', roundedRectPath(box, radius));
    });
}

interface Bounds { x: number; y: number; width: number; height: number }

/** The bounds of the points in a path's data. */
export function pathBounds(d: string): Bounds | null {
    const numbers = d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];
    if (numbers.length < 4) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i + 1 < numbers.length; i += 2) {
        minX = Math.min(minX, numbers[i]);
        maxX = Math.max(maxX, numbers[i]);
        minY = Math.min(minY, numbers[i + 1]);
        maxY = Math.max(maxY, numbers[i + 1]);
    }
    return {x: minX, y: minY, width: maxX - minX, height: maxY - minY};
}

function roundedRectPath({x, y, width: w, height: h}: Bounds, radius: number): string {
    const r = Math.min(radius, w / 2, h / 2);
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
        `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
        `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}
