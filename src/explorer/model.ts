// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/**
 * The graph a dependency explorer draws. A server builds it from a spec: each
 * node is one model in the spec, and each edge says one model uses another.
 * The explorer adds the layout (x, y and the edge sections) from ELK.
 */

/** One model in the graph. */
export interface GraphNode {
    id: string;
    idHash?: string;
    nodePath?: string;
    /** The node this one hangs from. The root has none. */
    parentId: string;
    hash?: string;
    x?: number;
    y?: number;
    width: number;
    height: number;
    /** The model itself, as the spec writes it. Its shape depends on `type`. */
    instance: any;
    label: string;
    /** The ids of the nodes this one points to. */
    nodes?: string[];
    keyLine?: number;
    valueLine?: number;
    /** The node kind, for example `schema` or `pathItem`. It picks the template. */
    type: string;
    violationIds?: string[];
    isArray?: boolean;
    arrayValues?: number;
    propertyCount?: number;
    arrayIndex?: number;
    extensions?: number;
    filtered?: boolean;
    /** True when the node only shows what uses the focused node. */
    dependency?: boolean;
    polyType?: string;
    isPoly?: boolean;
    origin?: string;
    path?: string;
    /** A link to the node's own page, when a host gives one. */
    href?: string;
}

/** One edge: the source node uses the target node. */
export interface GraphEdge {
    id: string;
    sources: string[];
    targets: string[];
    sections?: GraphEdgeSection[];
    /** The reference the edge follows, or empty when the target is inline. */
    ref: string;
    /** The polymorphic keyword (allOf, oneOf, anyOf) the edge follows, if any. */
    poly?: string;
    container?: string;
    dependency?: boolean;
}

/** A point in layout space. */
export interface GraphPoint {
    x: number;
    y: number;
}

/** One routed piece of an edge, as ELK returns it. */
export interface GraphEdgeSection {
    id?: string;
    startPoint: GraphPoint;
    endPoint: GraphPoint;
    bendPoints?: GraphPoint[];
}

/** One lint result a node can carry. */
export interface GraphViolation {
    message: string;
    path: string;
    ruleId: string;
    ruleSeverity: string;
}

/** What a host passes to `updateGraphResponse`. */
export interface GraphResponse {
    mode?: string;
    nodes: GraphNode[];
    edges: GraphEdge[];
    violations?: Record<string, GraphViolation>;
}

/** The lint results on one node, by severity. */
export interface ViolationCounts {
    errors: number;
    warnings: number;
    info: number;
}

/** countViolations counts a node's lint results by severity. */
export function countViolations(node: GraphNode | undefined, violations: Map<string, GraphViolation>): ViolationCounts {
    const counts: ViolationCounts = {errors: 0, warnings: 0, info: 0};
    if (!node?.violationIds) return counts;
    for (const id of node.violationIds) {
        const result = violations.get(id);
        if (!result) continue;
        if (result.ruleSeverity === 'error') counts.errors++;
        else if (result.ruleSeverity === 'warn') counts.warnings++;
        else counts.info++;
    }
    return counts;
}

/** The node kinds the default templates draw, by their `type`. */
export const GraphNodeKind = {
    document: 'document',
    info: 'info',
    license: 'license',
    contact: 'contact',
    tag: 'tag',
    server: 'server',
    components: 'components',
    schema: 'schema',
    securityScheme: 'securityScheme',
    parameter: 'parameter',
    header: 'header',
    requestBody: 'requestBody',
    mediaType: 'mediaType',
    response: 'response',
    link: 'link',
    callback: 'callback',
    pathItem: 'pathItem',
    operation: 'operation',
    xml: 'xml',
} as const;

