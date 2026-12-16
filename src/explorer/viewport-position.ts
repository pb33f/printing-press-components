// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

export type LayoutDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface ViewportTargetNode {
    id?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
}

export interface ViewportBox {
    width: number;
    height: number;
}

const EXPANSION_ANCHOR = 0.22;
const CENTER_ANCHOR = 0.5;

export function rootExpansionAnchor(direction: LayoutDirection): { x: number; y: number } {
    switch (direction) {
        case 'LEFT':
            return {x: 1 - EXPANSION_ANCHOR, y: CENTER_ANCHOR};
        case 'UP':
            return {x: CENTER_ANCHOR, y: 1 - EXPANSION_ANCHOR};
        case 'DOWN':
            return {x: CENTER_ANCHOR, y: EXPANSION_ANCHOR};
        case 'RIGHT':
        default:
            return {x: EXPANSION_ANCHOR, y: CENTER_ANCHOR};
    }
}

export function calculateRootViewportTarget(
    direction: LayoutDirection,
    rootNode: ViewportTargetNode,
    viewBox: ViewportBox
): { x: number; y: number } {
    const anchor = rootExpansionAnchor(direction);
    const nodeCenterX = (rootNode.x || 0) + (rootNode.width || 0) / 2;
    const nodeCenterY = (rootNode.y || 0) + (rootNode.height || 0) / 2;

    return {
        x: nodeCenterX - viewBox.width * anchor.x,
        y: nodeCenterY - viewBox.height * anchor.y
    };
}

export function calculateCenteredNodeViewportTarget(
    node: ViewportTargetNode,
    viewBox: ViewportBox
): { x: number; y: number } {
    const nodeCenterX = (node.x || 0) + (node.width || 0) / 2;
    const nodeCenterY = (node.y || 0) + (node.height || 0) / 2;

    return {
        x: nodeCenterX - viewBox.width / 2,
        y: nodeCenterY - viewBox.height / 2
    };
}

export function calculateNodeViewportTarget(
    direction: LayoutDirection,
    node: ViewportTargetNode,
    viewBox: ViewportBox
): { x: number; y: number } {
    if (node.id === 'root') {
        return calculateRootViewportTarget(direction, node, viewBox);
    }

    return calculateCenteredNodeViewportTarget(node, viewBox);
}
