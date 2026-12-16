// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/**
 * The events the dependency explorer sends. The names are the ones the pb33f
 * explorer used, so hosts that listen for them keep working.
 */

/** A node was clicked. The detail names it. */
export const ExplorerNodeClicked = 'explorerNodeClicked';

/** The point-of-view button on the active node was clicked. */
export const ExplorerPovModeClicked = 'explorerPovModeClicked';

/** The explorer asks its host to select a node, after a rotate or a change of layout. */
export const ModelTreeNodeClicked = 'modelTreeNodeClicked';

/** The detail of a node event. */
export interface NodeClickedEvent {
    nodeId: string;
    first?: boolean;
}

/** The detail of a point-of-view event. */
export interface ExplorerPovModeClickedEvent {
    nodeId: string;
}
