// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/icon/icon.js';
import {html, nothing, svg, type TemplateResult} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {repeat} from 'lit/directives/repeat.js';
import type {ElkExtendedEdge, ElkNode} from 'elkjs';
import {LightElement} from '../base/light-element.js';
import {createInProcessElkWorker} from './elk-layout.js';
import {edgePath, isEdgeCurve, sectionPoints, type EdgeCurve} from './edge-paths.js';
import {
    ExplorerNodeClicked,
    ExplorerPovModeClicked,
    ModelTreeNodeClicked,
    type ExplorerPovModeClickedEvent,
    type NodeClickedEvent,
} from './events.js';
import {ExpansionManager} from './expansion-manager.js';
import {LayoutFilterManager} from './layout-filter-manager.js';
import {countViolations, type GraphEdge, type GraphNode, type GraphResponse, type GraphViolation} from './model.js';
import {formatCount, graphBadge, graphIcon, graphNodeTemplate} from './node-templates.js';
import type {ExplorerEdge, ExplorerNode, GraphNodeContext, GraphNodeView} from './node-view.js';
import {calculateNodeViewportTarget} from './viewport-position.js';

export type {ExplorerEdge, ExplorerNode, GraphNodeContext, GraphNodeTemplate, GraphNodeView} from './node-view.js';
export type {EdgeCurve} from './edge-paths.js';
export {
    registerGraphNodeTemplate,
    graphNodeTemplate,
    defaultGraphNodeTemplate,
    DEFAULT_GRAPH_NODE_KIND,
    graphBadge,
    graphCode,
    graphHeader,
    graphIcon,
    graphRow,
    formatCount,
} from './node-templates.js';
export * from './events.js';
export * from './model.js';
export {createInProcessElkWorker} from './elk-layout.js';

/** The way the layout runs: from the left, the top, the right or the bottom. */
export enum Direction {
    UP = 'UP',
    DOWN = 'DOWN',
    LEFT = 'LEFT',
    RIGHT = 'RIGHT',
}

/** Makes the worker that runs ELK. A host sets one when it has its own. */
export type ElkWorkerFactory = () => Worker;

/** Makes the worker that finds a node's dependents. */
export type GraphDependentWorkerFactory = () => Worker;

/** An edge and how it is drawn this time. */
interface EdgeView {
    edge: ExplorerEdge;
    targetIsLeaf: boolean;
    visible: boolean;
    animated: boolean;
    dim: boolean;
}

/** One view box: the part of the layout the canvas shows. */
interface ViewBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

// Each explorer gets its own marker ids: the markers live in the page, so two
// explorers on one page must not share them.
let explorerCount = 0;

// A graph this big draws its edges still, so the page stays smooth.
const STILL_EDGE_NODE_COUNT = 50;

/**
 * `<pp-explorer>` draws a dependency graph: the models of a spec as cards,
 * and the references between them as edges. ELK lays it out; the explorer
 * pans, zooms, rotates and opens nodes.
 *
 * It renders in light DOM. Every part has a `pp-graph-*` or `pp-explorer-*`
 * class, and every colour, border, radius, font, shadow and animation comes
 * from the `--pp-graph-*` tokens, so a theme gives it its own look. A theme
 * that wants other card markup registers a node template with
 * `registerGraphNodeTemplate`. Two tokens are read when the graph is drawn:
 * `--pp-graph-canvas-pattern` (`none` or `dots`) and `--pp-graph-edge-curve`
 * (`bundle`, `rounded` or `straight`).
 *
 * @fires explorerNodeClicked - a node was clicked; `detail.nodeId` names it.
 * @fires explorerPovModeClicked - the point-of-view button on a node was clicked.
 * @fires modelTreeNodeClicked - after a rotate, asks the host to select the active node again.
 */
@customElement('pp-explorer')
export class ExplorerComponent extends LightElement {

    /**
     * Makes the graph-dependent worker. Set it before any explorer is made.
     * With none, there is no such worker.
     */
    static graphDependentWorkerFactory: GraphDependentWorkerFactory | null = null;

    /**
     * Makes the ELK layout worker. Set it before any explorer is made. With
     * none, ELK runs on the page's own thread.
     */
    static elkWorkerFactory: ElkWorkerFactory | null = null;

    @state() ready = false;

    /** Kept for hosts of the pb33f explorer. This explorer has no equalizer. */
    @property({type: Boolean}) renderEqualizer = false;

    /** Kept for hosts of the pb33f explorer. This explorer draws no controls of its own. */
    @property({type: Boolean}) hideControls = true;

    /** True when the explorer fills its container; false fills most of the window. */
    @property({type: Boolean, attribute: 'embedded-mode'}) embeddedMode = false;

    /** True when no point-of-view button is drawn. */
    @property({type: Boolean, attribute: 'disable-pov-mode'}) disablePovMode = false;

    /** True when schema cards leave out their example rows. */
    @property({type: Boolean, attribute: 'hide-examples'}) hideExamples = false;

    /** True when the graph is built around one node: every node it holds is shown. */
    @property({type: Boolean, attribute: 'pov-mode'}) povMode = false;

    /** The node the graph is built around. */
    @property({attribute: 'pov-node-id'}) povNodeId: string | null = null;

    /**
     * How edges are drawn. Empty reads the `--pp-graph-edge-curve` token, so
     * a theme decides.
     */
    @property({attribute: 'edge-curve'}) edgeCurve: EdgeCurve | '' = '';

    graphResponse: GraphResponse | undefined;
    povNode: GraphNode | null = null;
    povFocusNodeId: string | null = null;

    /** The view box the canvas shows, kept across renders. Null until set. */
    zoomX: number | null = null;
    zoomY: number | null = null;
    zoomW: number | null = null;
    zoomH: number | null = null;
    zoomMax = 8000;
    zoomMin = 50;

    direction: Direction = Direction.RIGHT;
    nodeNodeBetweenLayers = '100';
    nodeNode = '80';
    edgeNodeBetweenLayers = '30';
    edgeNode = '120';
    bendEdges = true;
    bendPoints = true;
    nodeLimitExceeded = false;

    /** The laid-out graph, as ELK returned it. */
    graph: ElkNode | undefined;
    nodes: ExplorerNode[] = [];
    edges: ExplorerEdge[] = [];
    nodeMap = new Map<string, GraphNode>();
    definitionCache = new Map<string, GraphNode>();
    edgeMap = new Map<string, GraphEdge>();
    violationMap = new Map<string, GraphViolation>();
    activeNode: GraphNode | undefined;
    previousActiveNodeId: string | null = null;
    collapsedNodes = new Map<string, boolean>();
    collapsedEdges = new Map<string, boolean>();
    hasMoreChildren = new Map<string, number>();

    private nodeViews: GraphNodeView[] = [];
    private nodeViewMap = new Map<string, GraphNodeView>();
    private edgeViews: EdgeView[] = [];
    private edgeViewMap = new Map<string, EdgeView>();

    private readonly markerPrefix = `pp-graph-${++explorerCount}`;
    private grabbed = false;
    private isDragging = false;
    private readonly dragThreshold = 5;
    private startX = 0;
    private startY = 0;
    private dragStartViewBoxX = 0;
    private dragStartViewBoxY = 0;
    private currentAnimationId = 0;
    private layoutRequestId = 0;
    private savedExpandedNodes: Set<string> | null = null;
    private savedVisibleChildrenCount: Map<string, number> | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private resizeRaf = 0;
    private containerWidth = 0;
    private containerHeight = 0;
    private elkLayoutWorker: Worker;
    private readonly graphDependentWorker: Worker | null;
    private readonly expansionManager: ExpansionManager;
    private readonly layoutFilterManager: LayoutFilterManager;

    constructor() {
        super();
        this.graphDependentWorker = ExplorerComponent.graphDependentWorkerFactory?.() ?? null;
        if (this.graphDependentWorker) {
            this.graphDependentWorker.onmessage = (e: MessageEvent) => {
                this.toggleNodeVisibility(e.data.filteredNodes, e.data.filteredEdges, e.data.collapse);
            };
        }
        this.elkLayoutWorker = ExplorerComponent.elkWorkerFactory?.() ?? createInProcessElkWorker();
        this.elkLayoutWorker.onerror = (e) => console.error('[explorer] ELK layout worker error:', e);

        this.expansionManager = new ExpansionManager({
            getNodeMap: () => this.nodeMap,
            getGraphResponseNodes: () => this.graphResponse?.nodes,
            buildGraph: () => this.buildGraph(),
            moveToNode: (node) => this.moveToNode(node),
            getActiveNode: () => this.activeNode,
            setActiveNode: (node) => this.setActiveNode(node),
            setPreviousActiveNodeId: (id) => { this.previousActiveNodeId = id; },
            getNodeScreenOffset: (nodeId) => this.getNodeScreenOffset(nodeId),
            restoreNodeScreenPosition: (nodeId, offset) => this.restoreNodeScreenPosition(nodeId, offset),
            preservePositions: () => this.layoutFilterManager.preservePositions(this.graph ?? null),
        });
        this.layoutFilterManager = new LayoutFilterManager({
            getExpandedNodes: () => this.expansionManager.expandedNodes,
            getVisibleChildrenCount: () => this.expansionManager.visibleChildrenCount,
            getPathRevealNodes: () => this.expansionManager.pathRevealNodes,
            getChildBatchSize: () => this.expansionManager.CHILD_BATCH_SIZE,
        });
    }

    get expandedNodes(): Set<string> { return this.expansionManager.expandedNodes; }
    get visibleChildrenCount(): Map<string, number> { return this.expansionManager.visibleChildrenCount; }

    /** The canvas's svg element, once the graph is drawn. */
    get svgItem(): SVGSVGElement | null {
        return this.querySelector(':scope > .pp-graph-canvas > svg');
    }

    connectedCallback() {
        super.connectedCallback();
        this.resizeObserver = new ResizeObserver(() => {
            cancelAnimationFrame(this.resizeRaf);
            this.resizeRaf = requestAnimationFrame(() => {
                const {width, height} = this.getBoundingClientRect();
                if (width === 0 || height === 0) return;
                if (Math.abs(width - this.containerWidth) < 2 && Math.abs(height - this.containerHeight) < 2) return;
                // Only the aspect ratio is kept. The view box is not changed
                // here, so a split panel that resizes cannot loop with it.
                this.containerWidth = width;
                this.containerHeight = height;
            });
        });
        this.resizeObserver.observe(this);
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.elkLayoutWorker.terminate();
        this.graphDependentWorker?.terminate();
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
    }

    /** updateGraphResponse draws a new graph. */
    updateGraphResponse(graphResponse: GraphResponse) {
        this.graphResponse = graphResponse;
        this.invalidateChildrenCache();
        this.violationMap.clear();
        for (const [id, violation] of Object.entries(graphResponse.violations ?? {})) {
            this.violationMap.set(id, violation);
        }
        this.buildGraphAndRender().then(() => {
            if (!this.activeNode) this.centerOnRoot();
        });
    }

    /** rotate turns the layout a quarter turn. */
    rotate() {
        const next: Record<Direction, Direction> = {
            [Direction.LEFT]: Direction.UP,
            [Direction.DOWN]: Direction.LEFT,
            [Direction.RIGHT]: Direction.DOWN,
            [Direction.UP]: Direction.RIGHT,
        };
        this.direction = next[this.direction];
        this.resetNodes();
        this.buildGraphAndRender().then(() => {
            if (!this.activeNode) return;
            this.dispatchEvent(new CustomEvent<NodeClickedEvent>(ModelTreeNodeClicked, {
                bubbles: true,
                composed: true,
                detail: {nodeId: this.activeNode.id},
            }));
        });
    }

    zoomIn() {
        this.zoom(-0.1);
    }

    zoomOut() {
        this.zoom(0.1);
    }

    /** zoom grows (positive) or shrinks (negative) the view box by a share of its size. */
    zoom(scale: number) {
        const svgEl = this.svgItem;
        if (!svgEl) return;
        scale = Math.abs(scale) < 0.02 ? (scale / Math.abs(scale)) * 0.02 : scale;
        const [x, y, width, height] = this.readViewBox(svgEl);
        const width2 = width + width * scale;
        const height2 = height + height * scale;
        if (width2 >= this.zoomMax || width2 <= this.zoomMin) return;
        this.writeViewBox(svgEl, {x: x + width / 2 - width2 / 2, y: y + height / 2 - height2 / 2, width: width2, height: height2});
    }

    /** reset turns the layout back to its first direction and shows the root. */
    reset() {
        const svgEl = this.svgItem;
        if (!svgEl) return;
        this.direction = Direction.RIGHT;
        const {width, height} = this.defaultViewBoxSize();
        this.writeViewBox(svgEl, {x: -150, y: -150, width, height});
        this.resetNodes();
        this.buildGraphAndRender().then(() => this.snapToRoot());
    }

    /** enterPovMode builds the graph around one node, keeping what was open to put back later. */
    enterPovMode(nodeId: string, povNode: GraphNode): void {
        const saved = this.expansionManager.saveState();
        this.savedExpandedNodes = saved.expandedNodes;
        this.savedVisibleChildrenCount = saved.visibleChildrenCount;
        this.povMode = true;
        this.povFocusNodeId = nodeId;
        this.povNode = povNode;
        this.povNodeId = nodeId;
    }

    /** exitPovMode leaves point-of-view mode and opens what was open before. */
    exitPovMode(invalidateCache = true): void {
        if (this.savedExpandedNodes && this.savedVisibleChildrenCount) {
            this.expansionManager.restoreState({expandedNodes: this.savedExpandedNodes, visibleChildrenCount: this.savedVisibleChildrenCount});
            this.savedExpandedNodes = null;
            this.savedVisibleChildrenCount = null;
        }
        this.graphResponse?.nodes?.forEach((node) => { if (node.dependency) node.dependency = false; });
        this.graphResponse?.edges?.forEach((edge) => { if (edge.dependency) edge.dependency = false; });
        this.povMode = false;
        this.povNode = null;
        if (invalidateCache) this.invalidateChildrenCache();
    }

    toggleNodeExpansion(nodeId: string) {
        this.expansionManager.toggleNodeExpansion(nodeId);
    }

    loadMoreChildren(parentId: string) {
        this.expansionManager.loadMoreChildren(parentId);
    }

    isNodeExpanded(nodeId: string): boolean {
        return this.expansionManager.isNodeExpanded(nodeId);
    }

    isNodeCurrentlyVisible(nodeId: string): boolean {
        return this.expansionManager.isNodeCurrentlyVisible(nodeId);
    }

    ensureNodesVisible(nodes: GraphNode[]): void {
        this.expansionManager.ensureNodesVisible(nodes);
    }

    revealPathToNode(nodeId: string): void {
        this.expansionManager.revealPathToNode(nodeId, this.povMode);
    }

    clearPathReveal(): void {
        this.expansionManager.clearPathReveal();
    }

    invalidateChildrenCache(): void {
        this.expansionManager.invalidateChildrenCache();
        this.layoutFilterManager.invalidateChildrenCache();
    }

    /** toggleNodeVisibility hides or shows nodes and edges in place, with no new layout. */
    toggleNodeVisibility(nodes: GraphNode[], edges: GraphEdge[], collapse: boolean) {
        for (const node of nodes) {
            const view = node?.id ? this.nodeViewMap.get(node.id) : undefined;
            if (!view || view.visible !== collapse) continue;
            view.visible = !collapse;
            if (collapse) this.collapsedNodes.set(node.id, true);
            else this.collapsedNodes.delete(node.id);
        }
        for (const edge of edges) {
            const view = edge?.id ? this.edgeViewMap.get(edge.id) : undefined;
            if (!view || view.visible !== collapse) continue;
            view.visible = !collapse;
            if (collapse) this.collapsedEdges.set(edge.id, true);
            else this.collapsedEdges.delete(edge.id);
        }
        this.requestUpdate();
    }

    /** resetSelection clears the active node. */
    resetSelection(): void {
        this.setActiveNode(undefined);
        this.previousActiveNodeId = null;
    }

    /** moveToNode brings a node to the middle of the canvas, gliding unless `snap` is set. */
    moveToNode(node: GraphNode, _first = false, snap = false) {
        const svgEl = this.svgItem;
        const found = this.layoutNode(node.id);
        if (!svgEl || !found || found.x === undefined || found.y === undefined || found.filtered) return;
        const target = calculateNodeViewportTarget(this.direction, found, svgEl.viewBox.baseVal);
        if (snap) this.snapViewBox(target.x, target.y);
        else this.animateViewBox(target.x, target.y, 200);
    }

    /** centerOnRoot glides to the root node and makes it active. */
    centerOnRoot() {
        const root = this.layoutNode('root');
        if (!root || root.x === undefined || root.y === undefined) return;
        const viewBox = this.svgItem?.viewBox?.baseVal;
        if (viewBox) {
            const target = calculateNodeViewportTarget(this.direction, root, viewBox);
            this.animateViewBox(target.x, target.y, 200);
        }
        this.activeNode = root;
    }

    /** snapToRoot jumps to the root node and makes it active. */
    snapToRoot() {
        const root = this.layoutNode('root');
        if (!root || root.x === undefined || root.y === undefined) return;
        const viewBox = this.svgItem?.viewBox?.baseVal;
        if (viewBox) {
            const target = calculateNodeViewportTarget(this.direction, root, viewBox);
            this.snapViewBox(target.x, target.y);
        }
        this.activeNode = root;
    }

    // --- layout ----------------------------------------------------------

    private generateOptions(): Record<string, string> {
        return {
            'spacing.nodeNodeBetweenLayers': this.nodeNodeBetweenLayers,
            'spacing.nodeNode': this.nodeNode,
            'elk.nodeLabels.placement': 'INSIDE V_CENTER H_RIGHT',
            'elk.algorithm': 'layered',
            'elk.direction': this.direction,
            'org.eclipse.elk.edgeRouting': 'ORTHOGONAL',
            'elk.layered.unnecessaryBendpoints': 'true',
            'elk.layered.spacing.edgeNodeBetweenLayers': this.edgeNodeBetweenLayers,
            'org.eclipse.elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
            'org.eclipse.elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST',
            'nodePlacement.strategy': 'BRANDES_KOEPF',
            'org.eclipse.elk.spacing.edgeLabel': '0',
            'org.eclipse.elk.spacing.edgeNode': this.edgeNode,
            'org.eclipse.elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
            'org.eclipse.elk.spacing.portPort': '10',
            // Interactive mode keeps positions steady when nodes open.
            'elk.interactive': 'true',
            'elk.interactiveLayout': 'true',
            'elk.layered.interactiveReferencePoint': 'CENTER',
            'elk.layered.crossingMinimization.semiInteractive': 'true',
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        };
    }

    /** buildGraph lays out the nodes that are open, then builds the views. */
    buildGraph(): Promise<ElkNode> {
        const requestId = ++this.layoutRequestId;
        const layoutOptions = this.generateOptions();
        const filtered = this.layoutFilterManager.filterGraphByExpansion(
            this.graphResponse?.nodes ?? [], this.graphResponse?.edges ?? [], this.povMode);
        this.hasMoreChildren = filtered.hasMoreChildren;
        this.layoutFilterManager.applyPositionHints(filtered.nodes);
        const graph = {id: 'root', layoutOptions, children: filtered.nodes, edges: filtered.edges};
        this.nodeMap.clear();

        return new Promise((resolve, reject) => {
            const cleanup = () => {
                this.elkLayoutWorker.removeEventListener('message', onMessage);
                this.elkLayoutWorker.removeEventListener('error', onError);
            };
            const onMessage = (e: MessageEvent) => {
                // An answer to an older request is dropped; a newer one is on its way.
                if (e.data.requestId !== requestId) return;
                cleanup();
                if (e.data.success) {
                    this.graph = e.data.graph as ElkNode;
                    this.readyGo();
                    resolve(this.graph);
                } else {
                    reject(new Error(e.data.error));
                }
            };
            const onError = (error: ErrorEvent) => {
                cleanup();
                reject(new Error(`Worker error: ${error.message}`));
            };
            this.elkLayoutWorker.addEventListener('message', onMessage);
            this.elkLayoutWorker.addEventListener('error', onError);
            this.elkLayoutWorker.postMessage({requestId, graph, layoutOptions});
        });
    }

    private async buildGraphAndRender(): Promise<void> {
        await this.buildGraph();
        await this.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    private readyGo() {
        this.buildNodeViews();
        this.buildEdgeViews();
        this.ready = true;
        this.requestUpdate();
    }

    private resetNodes() {
        this.graph?.children?.forEach((child) => {
            delete child.x;
            delete child.y;
        });
        this.graph?.edges?.forEach((edge: ElkExtendedEdge) => {
            delete edge.sections;
        });
    }

    private buildNodeViews() {
        this.nodeMap.clear();
        this.definitionCache.clear();
        this.edgeMap.clear();
        for (const node of this.graphResponse?.nodes ?? []) {
            this.nodeMap.set(node.id, node);
            if (node.instance && typeof node.instance === 'object' && !node.instance.$ref) {
                this.definitionCache.set(node.id, node);
            }
        }
        for (const edge of this.graphResponse?.edges ?? []) {
            this.edgeMap.set(edge.id, edge);
        }

        const nodes: ExplorerNode[] = [];
        const views: GraphNodeView[] = [];
        const viewMap = new Map<string, GraphNodeView>();
        for (const c of this.graph?.children ?? []) {
            const child = c as ExplorerNode;
            if (child.x && child.y) {
                child.x = Math.round(child.x);
                child.y = Math.round(child.y);
            }
            const source = this.nodeMap.get(child.id);
            child.violationIds = source?.violationIds;
            const isDependency = source?.dependency || false;
            const view: GraphNodeView = {
                id: child.id,
                kind: child.type,
                label: child.label,
                node: child,
                instance: resolveInstance(child, this.definitionCache.get(child.id), source),
                // The card is 2 units narrower than the box ELK placed: its
                // 1px sides make up the rest, as in the pb33f explorer.
                width: (child.width ?? 0) - 2,
                height: child.height ?? 0,
                active: !!this.activeNode && this.activeNode.id === child.id,
                expanded: this.expandedNodes.has(child.id),
                isLeaf: !(child.nodes && child.nodes.length > 0),
                isRef: false,
                dim: isDependency && this.povMode,
                moreChildrenCount: this.hasMoreChildren.get(child.id) || 0,
                visible: true,
                inputs: [],
                outputs: [],
            };
            views.push(view);
            viewMap.set(child.id, view);
            nodes.push(child);
        }
        this.nodes = nodes;
        this.nodeViews = views;
        this.nodeViewMap = viewMap;
    }

    private buildEdgeViews() {
        const still = this.nodeLimitExceeded || (this.graph?.children?.length ?? 0) > STILL_EDGE_NODE_COUNT;
        const edges: ExplorerEdge[] = [];
        const views: EdgeView[] = [];
        const viewMap = new Map<string, EdgeView>();
        for (const e of this.graph?.edges ?? []) {
            const edge = e as ExplorerEdge;
            const source = this.nodeViewMap.get(edge.sources[0]);
            const target = this.nodeViewMap.get(edge.targets[0]);
            source?.outputs.push(edge);
            target?.inputs.push(edge);
            if (edge.ref.length > 0 && source) source.isRef = true;
            const isDependency = this.edgeMap.get(edge.id)?.dependency || false;
            const view: EdgeView = {
                edge,
                targetIsLeaf: false,
                visible: !this.collapsedEdges.has(edge.id),
                animated: !still,
                dim: isDependency && this.povMode,
            };
            edges.push(edge);
            views.push(view);
            viewMap.set(edge.id, view);
        }
        this.edges = edges;
        this.edgeViews = views;
        this.edgeViewMap = viewMap;
        this.markLeaves();
    }

    // markLeaves finds the nodes no edge leaves, and marks the edges into them.
    // A reference out of a node makes the edge into it a normal edge again.
    private markLeaves() {
        for (const view of this.nodeViews) {
            if (view.outputs.length <= 0) {
                view.isLeaf = true;
                for (const edge of view.inputs) {
                    const e = this.edgeViewMap.get(edge.id);
                    if (e) e.targetIsLeaf = true;
                }
                continue;
            }
            for (const edge of view.outputs) {
                if (edge.ref === '') continue;
                const e = this.edgeViewMap.get(edge.id);
                if (e && e.targetIsLeaf) {
                    e.targetIsLeaf = false;
                    view.isLeaf = false;
                    view.isRef = true;
                }
            }
        }
    }

    // --- active node -----------------------------------------------------

    private setActiveNode(node: GraphNode | undefined) {
        if (this.previousActiveNodeId) {
            const previous = this.nodeViewMap.get(this.previousActiveNodeId);
            if (previous) previous.active = false;
        }
        if (this.activeNode) {
            const current = this.nodeViewMap.get(this.activeNode.id);
            if (current) current.active = false;
        }
        this.activeNode = node;
        if (node) {
            const view = this.nodeViewMap.get(node.id);
            if (view) view.active = true;
        }
        this.requestUpdate();
    }

    // --- view box --------------------------------------------------------

    private layoutNode(id: string): ExplorerNode | undefined {
        return this.graph?.children?.find((n) => n.id === id) as ExplorerNode | undefined;
    }

    private readViewBox(svgEl: SVGSVGElement): [number, number, number, number] {
        return (svgEl.getAttribute('viewBox')?.split(' ').map(Number) ?? [0, 0, 0, 0]) as [number, number, number, number];
    }

    private writeViewBox(svgEl: SVGSVGElement, box: ViewBox) {
        svgEl.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
        this.zoomX = box.x;
        this.zoomY = box.y;
        this.zoomW = box.width;
        this.zoomH = box.height;
    }

    private buildBaseViewBox(): number {
        return 600 + (this.graph?.children?.length ?? 0);
    }

    // defaultViewBoxSize is the size of a fresh view box: a square around the
    // graph, stretched to the canvas's aspect ratio.
    private defaultViewBoxSize(): {width: number; height: number} {
        const base = this.buildBaseViewBox() + 300;
        if (this.containerWidth <= 0 || this.containerHeight <= 0) return {width: base, height: base};
        const aspect = this.containerWidth / this.containerHeight;
        return aspect > 1 ? {width: base * aspect, height: base} : {width: base, height: base / aspect};
    }

    private animateViewBox(targetX: number, targetY: number, duration: number) {
        const svgEl = this.svgItem;
        if (!svgEl) return;
        const animationId = ++this.currentAnimationId;
        const viewBox = svgEl.viewBox.baseVal;
        const startX = viewBox.x;
        const startY = viewBox.y;
        const startTime = performance.now();
        const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const step = (time: number) => {
            if (animationId !== this.currentAnimationId) return;
            const t = Math.min((time - startTime) / duration, 1);
            const eased = ease(t);
            viewBox.x = startX + (targetX - startX) * eased;
            viewBox.y = startY + (targetY - startY) * eased;
            this.zoomX = viewBox.x;
            this.zoomY = viewBox.y;
            if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    private snapViewBox(targetX: number, targetY: number) {
        const svgEl = this.svgItem;
        if (!svgEl) return;
        this.currentAnimationId++;
        const viewBox = svgEl.viewBox.baseVal;
        viewBox.x = targetX;
        viewBox.y = targetY;
        this.zoomX = targetX;
        this.zoomY = targetY;
        this.zoomW = viewBox.width;
        this.zoomH = viewBox.height;
    }

    private getNodeScreenOffset(nodeId: string): {x: number; y: number} | null {
        const viewBox = this.svgItem?.viewBox?.baseVal;
        const node = this.layoutNode(nodeId);
        if (!viewBox || !node || node.x === undefined || node.y === undefined) return null;
        return {
            x: node.x + (node.width || 0) / 2 - (viewBox.x + viewBox.width / 2),
            y: node.y + (node.height || 0) / 2 - (viewBox.y + viewBox.height / 2),
        };
    }

    private restoreNodeScreenPosition(nodeId: string, offset: {x: number; y: number}) {
        const viewBox = this.svgItem?.viewBox?.baseVal;
        const node = this.layoutNode(nodeId);
        if (!viewBox || !node || node.x === undefined || node.y === undefined) return;
        const centerX = node.x + (node.width || 0) / 2 - offset.x;
        const centerY = node.y + (node.height || 0) / 2 - offset.y;
        this.snapViewBox(centerX - viewBox.width / 2, centerY - viewBox.height / 2);
    }

    // --- pointer ---------------------------------------------------------

    private onMouseDown(evt: MouseEvent) {
        const svgEl = this.svgItem;
        if (!svgEl) return;
        this.grabbed = true;
        this.startX = evt.clientX;
        this.startY = evt.clientY;
        this.dragStartViewBoxX = svgEl.viewBox.baseVal.x;
        this.dragStartViewBoxY = svgEl.viewBox.baseVal.y;
    }

    private onMouseUp() {
        this.grabbed = false;
        this.setDragging(false);
    }

    private onMouseMove(evt: MouseEvent) {
        if (!this.grabbed) return;
        const moved = Math.hypot(evt.clientX - this.startX, evt.clientY - this.startY);
        if (!this.isDragging && moved > this.dragThreshold) this.setDragging(true);
        if (!this.isDragging) return;
        requestAnimationFrame(() => {
            const svgEl = this.svgItem;
            if (!svgEl) return;
            const viewBox = svgEl.viewBox.baseVal;
            const dx = (evt.clientX - this.startX) * (viewBox.width / svgEl.clientWidth);
            const dy = (evt.clientY - this.startY) * (viewBox.height / svgEl.clientHeight);
            viewBox.x = this.dragStartViewBoxX - dx;
            viewBox.y = this.dragStartViewBoxY - dy;
            this.zoomX = viewBox.x;
            this.zoomY = viewBox.y;
            this.zoomW = viewBox.width;
            this.zoomH = viewBox.height;
        });
    }

    // The grabbing cursor is a class, so a theme can choose the cursor.
    private setDragging(dragging: boolean) {
        this.isDragging = dragging;
        this.querySelector(':scope > .pp-graph-canvas')?.classList.toggle('pp-graph-canvas--dragging', dragging);
    }

    private onWheel(evt: WheelEvent) {
        // On a reading page a plain wheel scrolls the page past the diagram;
        // a pinch (which the browser sends with ctrlKey) or Ctrl/Cmd and the
        // wheel zooms it. Opened on its own (a dialog, or full screen) there
        // is no page to scroll, so the wheel zooms.
        const ownView = this.closest("wa-dialog, dialog") !== null || Boolean(document.fullscreenElement);
        if (!ownView && !evt.ctrlKey && !evt.metaKey) return;
        evt.preventDefault();
        const svgEl = this.svgItem;
        if (!svgEl) return;
        let scale = evt.deltaY / 1000;
        scale = Math.abs(scale) < 0.02 ? 0.02 * evt.deltaY / Math.abs(evt.deltaY) : scale;
        const pt = new DOMPoint(evt.clientX, evt.clientY).matrixTransform(svgEl.getScreenCTM()?.inverse());
        const [x, y, width, height] = this.readViewBox(svgEl);
        const width2 = width + width * scale;
        const height2 = height + height * scale;
        const x2 = pt.x - ((pt.x - x) / width) * width2;
        const y2 = pt.y - ((pt.y - y) / height) * height2;
        if (width2 >= this.zoomMax || width2 <= this.zoomMin) return;
        if ([x2, y2, width2, height2].some(Number.isNaN)) return;
        requestAnimationFrame(() => this.writeViewBox(svgEl, {x: x2, y: y2, width: width2, height: height2}));
    }

    // --- rendering -------------------------------------------------------

    // token reads one of the tokens the explorer reads when it draws.
    private token(name: string): string {
        return getComputedStyle(this).getPropertyValue(name).trim();
    }

    private resolveCurve(): EdgeCurve {
        if (!this.bendEdges) return 'straight';
        if (this.edgeCurve) return this.edgeCurve;
        const token = this.token('--pp-graph-edge-curve');
        return isEdgeCurve(token) ? token : 'bundle';
    }

    private selectNode(view: GraphNodeView) {
        this.dispatchEvent(new CustomEvent<NodeClickedEvent>(ExplorerNodeClicked, {
            bubbles: true,
            composed: true,
            detail: {nodeId: view.id},
        }));
    }

    private activatePovMode(view: GraphNodeView) {
        this.dispatchEvent(new CustomEvent<ExplorerPovModeClickedEvent>(ExplorerPovModeClicked, {
            bubbles: true,
            composed: true,
            detail: {nodeId: view.id},
        }));
    }

    private dependentsVisible(view: GraphNodeView): boolean {
        return !!view.node.nodes?.some((id) => this.nodeMap.has(id));
    }

    private nodeContext(view: GraphNodeView): GraphNodeContext {
        return {
            nodeMap: this.nodeMap,
            violations: this.violationMap,
            hideExamples: this.hideExamples,
            povMode: this.povMode,
            povNodeId: this.povNodeId,
            disablePovMode: this.disablePovMode,
            card: (content) => this.renderCard(view, content),
            dependentToggle: () => this.renderDependentToggle(view),
            select: () => this.selectNode(view),
        };
    }

    private renderDependentToggle(view: GraphNodeView): TemplateResult | typeof nothing {
        if (!this.dependentsVisible(view)) return nothing;
        const toggle = (e: Event) => {
            e.stopPropagation();
            view.expanded = !view.expanded;
            this.toggleNodeExpansion(view.id);
        };
        return html`<button type="button" class="pp-graph-icon-button pp-graph-node__toggle"
            aria-expanded=${view.expanded ? 'true' : 'false'} aria-label="Toggle dependents"
            @pointerdown=${(e: Event) => e.stopPropagation()} @click=${toggle}>
            <wa-icon name=${view.expanded ? 'dash-square' : 'plus-square'}></wa-icon></button>`;
    }

    private renderCard(view: GraphNodeView, content: unknown): TemplateResult {
        const counts = countViolations(view.node, this.violationMap);
        const classes = ['pp-graph-node', `pp-graph-node--${view.kind}`];
        if (view.active) classes.push('pp-graph-node--active');
        if (view.height <= 30) classes.push('pp-graph-node--single-line');
        if (view.isRef && view.outputs.length === 1) classes.push('pp-graph-node--ref');
        if (view.node.dependency && view.dim) classes.push('pp-graph-node--dependent');
        if (counts.errors + counts.warnings + counts.info > 0) classes.push('pp-graph-node--has-violations');
        const extensions = view.node.extensions || view.instance?.extensions;
        return html`
            <div class=${classes.join(' ')} style="height: ${view.height}px; width: ${view.width}px" @click=${() => this.selectNode(view)}>
                <div class="pp-graph-node__content">
                    ${content}
                    ${extensions ? html`<div class="pp-graph-node__row"><span class="pp-graph-node__chevron">&nbsp;&gt;</span>${graphIcon('extensions')} Extensions ${graphBadge(extensions)}</div>` : nothing}
                </div>
            </div>
            ${view.node.isArray ? html`<div class="pp-graph-node__array-type">Array[]</div>` : nothing}
            ${this.renderViolations(counts)}
            ${this.renderPovButton(view)}
            ${view.moreChildrenCount > 0 && view.expanded ? html`
                <button type="button" class="pp-graph-node__load-more" title="Load ${view.moreChildrenCount} more children"
                    @click=${(e: Event) => { e.stopPropagation(); this.loadMoreChildren(view.id); }}>
                    <wa-icon name="node-plus"></wa-icon>${view.moreChildrenCount}</button>` : nothing}
            ${view.active ? html`<wa-icon name="arrow-up" class="pp-graph-node__active-icon"></wa-icon>` : nothing}`;
    }

    private renderViolations(counts: {errors: number; warnings: number; info: number}): TemplateResult | typeof nothing {
        if (counts.errors + counts.warnings + counts.info <= 0) return nothing;
        const parts: TemplateResult[] = [];
        const add = (icon: string, color: string, n: number, cls: string) => {
            if (n <= 0) return;
            if (parts.length > 0) parts.push(html`<span class="pp-graph-violations__sep"> | </span>`);
            parts.push(html`<pp-model-icon color=${color} size="small" icon=${icon}></pp-model-icon><span class="pp-graph-violations__count pp-graph-violations__count--${cls}">${formatCount(n)}</span>`);
        };
        add('error', 'error', counts.errors, 'error');
        add('warning', 'warning', counts.warnings, 'warning');
        add('info', 'primary', counts.info, 'info');
        return html`<div class="pp-graph-violations">${parts}</div>`;
    }

    private renderPovButton(view: GraphNodeView): TemplateResult | typeof nothing {
        if (this.disablePovMode || !view.active || view.id === 'root') return nothing;
        if (this.povMode && this.povNodeId === view.id) return nothing;
        return html`<button type="button" class="pp-graph-icon-button pp-graph-node__pov"
            aria-label="Point of view mode" title="Point of view mode - re-build graph around this node"
            @click=${(e: Event) => { e.stopPropagation(); this.activatePovMode(view); }}><wa-icon name="binoculars"></wa-icon></button>`;
    }

    private renderEdge(view: EdgeView, curve: EdgeCurve) {
        if (!view.visible) return nothing;
        const edge = view.edge;
        const isRef = edge.ref.length > 0;
        const isPoly = !!edge.poly;
        const classes = ['pp-graph-edge'];
        if (isRef) classes.push('pp-graph-edge--ref');
        if (view.targetIsLeaf) classes.push('pp-graph-edge--leaf');
        if (isPoly) classes.push('pp-graph-edge--poly', `pp-graph-edge--${edge.poly}`);
        if (edge.dependency && view.dim) classes.push('pp-graph-edge--dim');
        if (!view.animated) classes.push('pp-graph-edge--still');
        // The marker follows the edge kind: a reference, a polymorphic edge, or a plain one.
        const tip = view.targetIsLeaf ? 'leaf' : 'arrow';
        const marker = `${this.markerPrefix}-${tip}${isPoly ? '-poly' : isRef ? '-ref' : ''}`;
        const cls = classes.join(' ');
        return (edge.sections ?? []).map((section) => svg`<path class=${cls} d=${edgePath(sectionPoints(section, this.bendPoints), curve)}
            pointer-events="none" marker-end="url(#${marker})"></path>`);
    }

    private renderMarkers() {
        const p = this.markerPrefix;
        const arrow = (id: string, kind: string) => svg`<marker id="${p}-${id}" class="pp-graph-marker pp-graph-marker--${kind}"
            viewBox="0 0 12 12" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z"></path></marker>`;
        const leaf = (id: string, kind: string) => svg`<marker id="${p}-${id}" class="pp-graph-marker pp-graph-marker--${kind}"
            viewBox="0 0 6 12" refX="3" refY="3" markerWidth="6" markerHeight="12" orient="auto">
            <rect x="0" y="0" width="3" height="6"></rect></marker>`;
        return svg`<defs>
            ${arrow('arrow', 'arrow')}${arrow('arrow-ref', 'ref')}${arrow('arrow-poly', 'poly')}
            ${leaf('leaf', 'leaf')}${leaf('leaf-ref', 'leaf-ref')}${leaf('leaf-poly', 'leaf-poly')}
        </defs>`;
    }

    private renderNode(view: GraphNodeView) {
        const node = view.node;
        if (!view.visible || node.x === undefined || node.y === undefined) return nothing;
        const template = graphNodeTemplate(view.kind);
        // The object is 30 units taller than the card, to hold the marks under it.
        return svg`<foreignObject class="pp-graph-node-object" x=${node.x} y=${node.y} width=${node.width ?? 0} height=${(node.height ?? 0) + 30}>
            <div xmlns="http://www.w3.org/1999/xhtml" class="pp-graph-node-body" style="height: ${view.height}px; width: ${view.width}px">${template(view, this.nodeContext(view))}</div>
        </foreignObject>`;
    }

    render() {
        if (!this.ready) {
            return html`<div class="pp-graph-loading"><span class="pp-graph-loading__spinner"></span>loading explorer...</div>`;
        }
        const {width, height} = this.defaultViewBoxSize();
        const x = this.zoomX ?? -150;
        const y = this.zoomY ?? -150;
        const w = this.zoomW ?? width;
        const h = this.zoomH ?? height;
        const pattern = this.token('--pp-graph-canvas-pattern') || 'none';
        const curve = this.resolveCurve();
        const canvasClasses = [
            'pp-graph-canvas',
            `pp-graph-canvas--${pattern}`,
            this.embeddedMode ? 'pp-graph-canvas--embedded' : 'pp-graph-canvas--page',
            this.isDragging ? 'pp-graph-canvas--dragging' : '',
        ].filter(Boolean).join(' ');
        return html`<div class=${canvasClasses}>
            <svg class="pp-graph-svg" preserveAspectRatio="xMidYMid meet" viewBox="${x} ${y} ${w} ${h}"
                @wheel=${this.onWheel} @mousedown=${this.onMouseDown} @mouseup=${this.onMouseUp} @mousemove=${this.onMouseMove}>
                ${this.renderMarkers()}
                <g class="pp-graph-edges">${repeat(this.edgeViews, (v) => v.edge.id, (v) => this.renderEdge(v, curve))}</g>
                <g class="pp-graph-nodes">${repeat(this.nodeViews, (v) => v.id, (v) => this.renderNode(v))}</g>
            </svg>
        </div>`;
    }
}

// resolveInstance picks the model a node draws: its own, unless that is only
// a reference, then the definition the reference points to.
function resolveInstance(child: ExplorerNode, definition: GraphNode | undefined, source: GraphNode | undefined): any {
    if (child.instance && typeof child.instance === 'object' && !child.instance.$ref) return child.instance;
    return definition?.instance || source?.instance;
}

declare global {
    interface HTMLElementTagNameMap {
        'pp-explorer': ExplorerComponent;
    }
}
