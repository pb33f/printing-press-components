// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/*
 * Which renderer draws a class diagram. A theme chooses with one token,
 * read when the diagram first draws:
 *
 *   --pp-class-diagram: mermaid;  Mermaid's SVG (pp-mermaid-renderer).
 *   --pp-class-diagram: cards;    themed HTML cards laid out by ELK (pp-class-graph).
 *
 * This module is small and loads neither renderer, so a host can ask before
 * it draws.
 */

/** The class diagram renderers a theme can choose. */
export type ClassDiagramRenderer = 'mermaid' | 'cards';

/** The token a theme sets to choose the class diagram renderer. */
export const CLASS_DIAGRAM_RENDERER_TOKEN = '--pp-class-diagram';

/** classDiagramRenderer reads the token on an element. Anything but `cards` is `mermaid`. */
export function classDiagramRenderer(element: Element): ClassDiagramRenderer {
    const value = getComputedStyle(element).getPropertyValue(CLASS_DIAGRAM_RENDERER_TOKEN).trim();
    return value === 'cards' ? 'cards' : 'mermaid';
}
