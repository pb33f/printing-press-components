// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import type {GraphNode as Node} from './model.js';

// ExpansionManager tracks which nodes are open and how many children each shows.

export interface ExpansionCallbacks {
    getNodeMap: () => Map<string, Node>;
    getGraphResponseNodes: () => Node[] | undefined;
    buildGraph: () => Promise<any>;
    moveToNode: (node: Node) => void;
    getActiveNode: () => Node | undefined;
    setActiveNode: (node: Node) => void;
    setPreviousActiveNodeId: (id: string | null) => void;
    getNodeScreenOffset: (nodeId: string) => { x: number; y: number } | null;
    restoreNodeScreenPosition: (nodeId: string, offset: { x: number; y: number }) => void;
    preservePositions: () => void;
}

export interface ExpansionState {
    expandedNodes: Set<string>;
    visibleChildrenCount: Map<string, number>;
    pathRevealNodes: Set<string>;
    pathRevealTarget: string | null;
}

export class ExpansionManager {
    private callbacks: ExpansionCallbacks;
    private childrenMapCache: Map<string, Node[]> | null = null;

    readonly expandedNodes: Set<string> = new Set(['root']);
    readonly visibleChildrenCount: Map<string, number> = new Map();
    readonly pathRevealNodes: Set<string> = new Set();
    pathRevealTarget: string | null = null;

    private pendingExpansionNodeId: string | null = null;
    private expansionNodeScreenOffset: { x: number; y: number } | null = null;

    readonly CHILD_BATCH_SIZE = 10;

    constructor(callbacks: ExpansionCallbacks) {
        this.callbacks = callbacks;
    }

    toggleNodeExpansion(nodeId: string): void {
        this.callbacks.preservePositions();

        this.pendingExpansionNodeId = nodeId;
        this.expansionNodeScreenOffset = this.callbacks.getNodeScreenOffset(nodeId);

        // Always clear path-revealed descendants on toggle — they were
        // added by revealPathToNode and should not persist across manual
        // expand/collapse actions.
        const hadPathRevealDescendants = this.clearPathRevealDescendants(nodeId);

        if (this.expandedNodes.has(nodeId)) {
            this.expandedNodes.delete(nodeId);
        } else if (hadPathRevealDescendants) {
            // Children were visible via pathReveal, not via expandedNodes.
            // The user's intent is to collapse, so don't add to expandedNodes.
        } else {
            this.expandedNodes.add(nodeId);
        }

        this.callbacks.buildGraph().then(() => {
            if (this.pendingExpansionNodeId && this.expansionNodeScreenOffset) {
                this.callbacks.restoreNodeScreenPosition(
                    this.pendingExpansionNodeId,
                    this.expansionNodeScreenOffset
                );
            }
            this.pendingExpansionNodeId = null;
            this.expansionNodeScreenOffset = null;
        });
    }

    loadMoreChildren(parentId: string): void {
        this.callbacks.preservePositions();

        this.pendingExpansionNodeId = parentId;
        this.expansionNodeScreenOffset = this.callbacks.getNodeScreenOffset(parentId);

        const current = this.visibleChildrenCount.get(parentId) || this.CHILD_BATCH_SIZE;
        this.visibleChildrenCount.set(parentId, current + this.CHILD_BATCH_SIZE);

        this.callbacks.buildGraph().then(() => {
            if (this.pendingExpansionNodeId && this.expansionNodeScreenOffset) {
                this.callbacks.restoreNodeScreenPosition(
                    this.pendingExpansionNodeId,
                    this.expansionNodeScreenOffset
                );
            }
            this.pendingExpansionNodeId = null;
            this.expansionNodeScreenOffset = null;
        });
    }

    isNodeExpanded(nodeId: string): boolean {
        return this.expandedNodes.has(nodeId);
    }

    isNodeCurrentlyVisible(nodeId: string): boolean {
        if (nodeId === 'root') return true;

        const nodeMap = this.callbacks.getNodeMap();
        const node = nodeMap.get(nodeId);
        if (!node) return false;

        const parentId = node.parentId || 'root';
        if (!this.expandedNodes.has(parentId)) return false;

        if (!this.childrenMapCache) return true;

        const children = this.childrenMapCache.get(parentId);
        if (!children) return true;

        const limit = this.visibleChildrenCount.get(parentId) || this.CHILD_BATCH_SIZE;
        const nodeIndex = children.findIndex(n => n.id === nodeId);
        return nodeIndex >= 0 && nodeIndex < limit;
    }

    ensureNodesVisible(nodes: Node[]): void {
        this.buildChildrenMapCache();

        for (const node of nodes) {
            const parentId = node.parentId || 'root';
            this.expandedNodes.add(parentId);

            const children = this.childrenMapCache!.get(parentId);
            if (!children) continue;

            const nodeIndex = children.findIndex(n => n.id === node.id);
            if (nodeIndex < 0) {
                children.push(node);
                const newIndex = children.length;
                const currentLimit = this.visibleChildrenCount.get(parentId) || this.CHILD_BATCH_SIZE;
                if (newIndex >= currentLimit) {
                    this.visibleChildrenCount.set(parentId, newIndex + 1);
                }
            } else {
                const currentLimit = this.visibleChildrenCount.get(parentId) || this.CHILD_BATCH_SIZE;
                if (nodeIndex >= currentLimit) {
                    this.visibleChildrenCount.set(parentId, nodeIndex + 1);
                }
            }
        }
    }

    revealPathToNode(nodeId: string, povMode: boolean): void {
        if (povMode) return;

        const nodeMap = this.callbacks.getNodeMap();
        const path: string[] = [];
        let currentId: string | undefined = nodeId;

        while (currentId && currentId !== 'root') {
            const node = nodeMap.get(currentId);
            if (!node) break;
            if (this.isNodeCurrentlyVisible(currentId) || this.pathRevealNodes.has(currentId)) {
                break;
            }
            path.push(currentId);
            currentId = node.parentId || 'root';
        }

        const targetNode = nodeMap.get(nodeId);

        if (path.length === 0) {
            if (targetNode) {
                this.callbacks.setPreviousActiveNodeId(this.callbacks.getActiveNode()?.id || null);
                this.callbacks.setActiveNode(targetNode);
                this.callbacks.moveToNode(targetNode);
            }
            return;
        }

        path.reverse();
        for (const pathNodeId of path) {
            this.pathRevealNodes.add(pathNodeId);
        }
        this.pathRevealTarget = nodeId;

        if (targetNode) {
            this.callbacks.setPreviousActiveNodeId(this.callbacks.getActiveNode()?.id || null);
            this.callbacks.setActiveNode(targetNode);
        }

        this.callbacks.buildGraph().then(() => {
            if (targetNode) {
                this.callbacks.moveToNode(targetNode);
            }
        });
    }

    clearPathReveal(): void {
        if (this.pathRevealNodes.size > 0) {
            this.pathRevealNodes.clear();
            this.pathRevealTarget = null;
        }
    }

    private clearPathRevealDescendants(parentId: string): boolean {
        if (this.pathRevealNodes.size === 0) return false;
        const nodeMap = this.callbacks.getNodeMap();
        const toRemove: string[] = [];
        for (const revealedId of this.pathRevealNodes) {
            // Walk up from the revealed node to see if it's a descendant of parentId.
            let currentId: string | undefined = revealedId;
            while (currentId && currentId !== 'root') {
                const node = nodeMap.get(currentId);
                if (!node) break;
                if (node.parentId === parentId) {
                    toRemove.push(revealedId);
                    break;
                }
                currentId = node.parentId;
            }
        }
        for (const id of toRemove) {
            this.pathRevealNodes.delete(id);
        }
        if (this.pathRevealTarget && toRemove.includes(this.pathRevealTarget)) {
            this.pathRevealTarget = null;
        }
        return toRemove.length > 0;
    }

    hasPathReveal(): boolean {
        return this.pathRevealNodes.size > 0;
    }

    invalidateChildrenCache(): void {
        this.childrenMapCache = null;
    }

    getChildrenMapCache(): Map<string, Node[]> | null {
        return this.childrenMapCache;
    }

    setChildrenMapCache(cache: Map<string, Node[]> | null): void {
        this.childrenMapCache = cache;
    }

    buildChildrenMapCache(): void {
        if (this.childrenMapCache) return;

        this.childrenMapCache = new Map<string, Node[]>();
        const nodes = this.callbacks.getGraphResponseNodes() || [];

        for (const node of nodes) {
            if (node.id === 'root') continue;
            const parentId = node.parentId || 'root';
            if (!this.childrenMapCache.has(parentId)) {
                this.childrenMapCache.set(parentId, []);
            }
            this.childrenMapCache.get(parentId)!.push(node);
        }
    }

    getState(): ExpansionState {
        return {
            expandedNodes: this.expandedNodes,
            visibleChildrenCount: this.visibleChildrenCount,
            pathRevealNodes: this.pathRevealNodes,
            pathRevealTarget: this.pathRevealTarget
        };
    }

    saveState(): { expandedNodes: Set<string>; visibleChildrenCount: Map<string, number> } {
        return {
            expandedNodes: new Set(this.expandedNodes),
            visibleChildrenCount: new Map(this.visibleChildrenCount)
        };
    }

    restoreState(state: { expandedNodes: Set<string>; visibleChildrenCount: Map<string, number> }): void {
        this.expandedNodes.clear();
        for (const id of state.expandedNodes) {
            this.expandedNodes.add(id);
        }

        this.visibleChildrenCount.clear();
        for (const [key, value] of state.visibleChildrenCount) {
            this.visibleChildrenCount.set(key, value);
        }
    }
}
