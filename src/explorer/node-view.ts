// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import type {ElkExtendedEdge, ElkNode} from 'elkjs';
import type {TemplateResult, nothing} from 'lit';
import type {GraphEdge, GraphNode, GraphViolation} from './model.js';

/** A node after layout: the graph node with ELK's position and size. */
export type ExplorerNode = ElkNode & GraphNode;

/** An edge after layout: the graph edge with ELK's sections. */
export type ExplorerEdge = ElkExtendedEdge & GraphEdge;

/**
 * GraphNodeView is what a node template draws: one node and its state in the
 * explorer. The engine owns it; a template only reads it.
 */
export interface GraphNodeView {
    readonly id: string;
    /** The node kind, for example `schema`. It picked the template. */
    readonly kind: string;
    readonly label: string;
    /** The node after layout. */
    readonly node: ExplorerNode;
    /** The model the node stands for, as the spec writes it. */
    readonly instance: any;
    /** The size of the card, in layout units. */
    readonly width: number;
    readonly height: number;
    /** True when the node is the selected one. */
    active: boolean;
    /** True when the node's children are shown. */
    expanded: boolean;
    /** True when no edge leaves the node. */
    isLeaf: boolean;
    /** True when the node's way out is a reference. */
    isRef: boolean;
    /** True when the node only shows what uses the focused node, so it is drawn dimmed. */
    dim: boolean;
    /** How many more children the node can show. */
    moreChildrenCount: number;
    /** False when the node is collapsed away. */
    visible: boolean;
    readonly inputs: ExplorerEdge[];
    readonly outputs: ExplorerEdge[];
}

/**
 * GraphNodeContext is what a template may ask of the explorer while it draws
 * one node.
 */
export interface GraphNodeContext {
    /** Every node in the graph, by id. */
    readonly nodeMap: ReadonlyMap<string, GraphNode>;
    /** The lint results the graph carries, by id. */
    readonly violations: ReadonlyMap<string, GraphViolation>;
    /** True when example rows are left out. */
    readonly hideExamples: boolean;
    /** True when the graph is built around one node. */
    readonly povMode: boolean;
    /** The node the graph is built around. */
    readonly povNodeId: string | null;
    /** True when the point-of-view button is never shown. */
    readonly disablePovMode: boolean;
    /**
     * The standard node card: the frame, which selects the node when clicked,
     * the content, an extensions row, and the marks under the card (array
     * type, lint counts, point-of-view button, load-more button, active arrow).
     */
    card(content: unknown): TemplateResult;
    /** The open and close control for the node's dependents, or nothing when there are none. */
    dependentToggle(): TemplateResult | typeof nothing;
    /** Selects the node, as a click on its card does. */
    select(): void;
}

/** A node template draws one node kind. */
export type GraphNodeTemplate = (view: GraphNodeView, ctx: GraphNodeContext) => TemplateResult;
