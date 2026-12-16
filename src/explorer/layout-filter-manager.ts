// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import type {GraphEdge as Edge, GraphNode as Node} from './model.js';
import type {ElkNode} from 'elkjs';

// LayoutFilterManager picks the nodes and edges to lay out, and keeps node positions
// steady between layouts.

export interface FilterResult {
    nodes: Node[];
    edges: Edge[];
    hasMoreChildren: Map<string, number>;
}

export interface LayoutFilterCallbacks {
    getExpandedNodes: () => Set<string>;
    getVisibleChildrenCount: () => Map<string, number>;
    getPathRevealNodes: () => Set<string>;
    getChildBatchSize: () => number;
}

export class LayoutFilterManager {
    private callbacks: LayoutFilterCallbacks;
    private childrenMapCache: Map<string, Node[]> | null = null;
    private positionCache: Map<string, { x: number; y: number }> = new Map();

    constructor(callbacks: LayoutFilterCallbacks) {
        this.callbacks = callbacks;
    }

    filterGraphByExpansion(
        allNodes: Node[],
        allEdges: Edge[],
        povMode: boolean
    ): FilterResult {
        const visibleNodes = new Map<string, Node>();
        const hasMoreChildren = new Map<string, number>();

        const expandedNodes = this.callbacks.getExpandedNodes();
        const visibleChildrenCount = this.callbacks.getVisibleChildrenCount();
        const pathRevealNodes = this.callbacks.getPathRevealNodes();
        const childBatchSize = this.callbacks.getChildBatchSize();

        const root = allNodes.find(n => n.id === 'root');
        if (root) visibleNodes.set('root', root);

        this.buildChildrenMapCache(allNodes);

        if (povMode) {
            for (const node of allNodes) {
                visibleNodes.set(node.id, node);
            }
        } else {
            const queue = ['root'];
            let queueIndex = 0;

            while (queueIndex < queue.length) {
                const currentId = queue[queueIndex++];

                if (expandedNodes.has(currentId)) {
                    const allChildren = this.childrenMapCache!.get(currentId) || [];
                    const limit = visibleChildrenCount.get(currentId) || childBatchSize;
                    const childrenToShow = allChildren.slice(0, limit);

                    for (const child of childrenToShow) {
                        visibleNodes.set(child.id, child);
                        queue.push(child.id);
                    }

                    if (allChildren.length > limit) {
                        hasMoreChildren.set(currentId, allChildren.length - limit);
                    }
                } else if (pathRevealNodes.size > 0) {
                    const allChildren = this.childrenMapCache!.get(currentId) || [];
                    for (const child of allChildren) {
                        if (pathRevealNodes.has(child.id)) {
                            visibleNodes.set(child.id, child);
                            queue.push(child.id);
                        }
                    }
                }
            }
        }

        const visibleEdges = allEdges.filter(e => {
            if (!visibleNodes.has(e.sources[0]) || !visibleNodes.has(e.targets[0])) {
                return false;
            }
            return true;
        });

        return {
            nodes: Array.from(visibleNodes.values()),
            edges: visibleEdges,
            hasMoreChildren
        };
    }

    preservePositions(graph: ElkNode | null): void {
        this.positionCache.clear();
        graph?.children?.forEach((child: ElkNode) => {
            if (child.x !== undefined && child.y !== undefined) {
                this.positionCache.set(child.id, { x: child.x, y: child.y });
            }
        });
    }

    applyPositionHints(nodes: Node[]): void {
        for (const node of nodes) {
            const cached = this.positionCache.get(node.id);
            if (cached) {
                node.x = cached.x;
                node.y = cached.y;
            }
        }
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

    private buildChildrenMapCache(allNodes: Node[]): void {
        if (this.childrenMapCache) return;

        this.childrenMapCache = new Map<string, Node[]>();
        for (const node of allNodes) {
            if (node.id === 'root') continue;
            const parentId = node.parentId || 'root';
            if (!this.childrenMapCache.has(parentId)) {
                this.childrenMapCache.set(parentId, []);
            }
            this.childrenMapCache.get(parentId)!.push(node);
        }
    }

    clearPositionCache(): void {
        this.positionCache.clear();
    }

    getPositionCache(): Map<string, { x: number; y: number }> {
        return this.positionCache;
    }
}
