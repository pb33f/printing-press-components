// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import type {GraphEdgeSection, GraphPoint} from './model.js';

/**
 * How an edge is drawn between its points.
 * - `bundle`: a smooth B-spline through the bend points.
 * - `rounded`: straight runs with small arcs at the corners.
 * - `straight`: straight runs with sharp corners.
 */
export type EdgeCurve = 'bundle' | 'rounded' | 'straight';

/** isEdgeCurve tells whether a token value names a curve. */
export function isEdgeCurve(value: string): value is EdgeCurve {
    return value === 'bundle' || value === 'rounded' || value === 'straight';
}

/** sectionPoints gives the points of one edge section, with or without its bend points. */
export function sectionPoints(section: GraphEdgeSection | undefined, withBends: boolean): GraphPoint[] {
    if (!section) return [];
    const points: GraphPoint[] = [section.startPoint];
    if (withBends && section.bendPoints) points.push(...section.bendPoints);
    points.push(section.endPoint);
    return normalizePoints(points);
}

/** normalizePoints drops repeated points and points in the middle of a straight run. */
export function normalizePoints(points: GraphPoint[]): GraphPoint[] {
    if (points.length <= 2) return [...points];
    const deduped: GraphPoint[] = [];
    for (const point of points) {
        const last = deduped[deduped.length - 1];
        if (!last || last.x !== point.x || last.y !== point.y) deduped.push(point);
    }
    if (deduped.length <= 2) return deduped;
    const normalized: GraphPoint[] = [deduped[0]];
    for (let i = 1; i < deduped.length - 1; i++) {
        const prev = normalized[normalized.length - 1];
        const current = deduped[i];
        const next = deduped[i + 1];
        const collinearX = prev.x === current.x && current.x === next.x;
        const collinearY = prev.y === current.y && current.y === next.y;
        if (!collinearX && !collinearY) normalized.push(current);
    }
    normalized.push(deduped[deduped.length - 1]);
    return normalized;
}

/** straightPath joins the points with straight lines. */
export function straightPath(points: GraphPoint[]): string {
    if (points.length === 0) return '';
    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) path += ` L ${points[i].x} ${points[i].y}`;
    return path;
}

// round3 keeps three decimals, as d3 paths do, so paths stay short.
function round3(n: number): number {
    return Math.round(n * 1000) / 1000;
}

/**
 * bundlePath draws a uniform cubic B-spline through the points. It is the
 * curve d3's curveBundle draws at beta 1 (the same as curveBasis): it starts
 * and ends on the end points and bends toward each point between them.
 */
export function bundlePath(points: GraphPoint[]): string {
    if (points.length === 0) return '';
    if (points.length === 1) return `M${round3(points[0].x)},${round3(points[0].y)}`;
    const p = points;
    let path = `M${round3(p[0].x)},${round3(p[0].y)}`;
    if (p.length === 2) return `${path}L${round3(p[1].x)},${round3(p[1].y)}`;
    // The first run goes straight to a point one sixth of the way to the second point.
    path += `L${round3((5 * p[0].x + p[1].x) / 6)},${round3((5 * p[0].y + p[1].y) / 6)}`;
    const curve = (x0: number, y0: number, x1: number, y1: number, x: number, y: number) => {
        path += `C${round3((2 * x0 + x1) / 3)},${round3((2 * y0 + y1) / 3)},`
            + `${round3((x0 + 2 * x1) / 3)},${round3((y0 + 2 * y1) / 3)},`
            + `${round3((x0 + 4 * x1 + x) / 6)},${round3((y0 + 4 * y1 + y) / 6)}`;
    };
    for (let i = 2; i < p.length; i++) {
        curve(p[i - 2].x, p[i - 2].y, p[i - 1].x, p[i - 1].y, p[i].x, p[i].y);
    }
    // The end: one more segment that lands on the last point, then a line to it.
    const n = p.length;
    curve(p[n - 2].x, p[n - 2].y, p[n - 1].x, p[n - 1].y, p[n - 1].x, p[n - 1].y);
    path += `L${round3(p[n - 1].x)},${round3(p[n - 1].y)}`;
    return path;
}

/** roundedPath joins the points with straight runs and rounds each corner with an arc. */
export function roundedPath(points: GraphPoint[], radius = 6): string {
    if (points.length <= 2) return straightPath(points);
    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1];
        const current = points[i];
        const next = points[i + 1];
        const inDx = current.x - prev.x;
        const inDy = current.y - prev.y;
        const outDx = next.x - current.x;
        const outDy = next.y - current.y;
        const inLen = Math.hypot(inDx, inDy);
        const outLen = Math.hypot(outDx, outDy);
        if (inLen === 0 || outLen === 0) continue;
        const r = Math.min(radius, inLen / 2, outLen / 2);
        const start = {x: current.x - (inDx / inLen) * r, y: current.y - (inDy / inLen) * r};
        const end = {x: current.x + (outDx / outLen) * r, y: current.y + (outDy / outLen) * r};
        const sweep = (inDx * outDy - inDy * outDx) > 0 ? 1 : 0;
        path += ` L ${start.x} ${start.y}`;
        path += ` A ${r} ${r} 0 0 ${sweep} ${end.x} ${end.y}`;
    }
    const last = points[points.length - 1];
    path += ` L ${last.x} ${last.y}`;
    return path;
}

/** edgePath draws an edge's points in a curve. */
export function edgePath(points: GraphPoint[], curve: EdgeCurve): string {
    if (curve === 'straight') return straightPath(points);
    if (curve === 'rounded') return roundedPath(points);
    return bundlePath(points) || straightPath(points);
}
