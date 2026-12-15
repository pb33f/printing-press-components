// Copyright 2023-2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import type {MermaidConfig} from 'mermaid';

/**
 * The diagram tokens a theme sets. Mermaid draws in its own colours unless it
 * is told otherwise, so every colour, font and size it uses comes from one of
 * these. styles/components.css gives each a default from the --pp-color-*
 * tokens; a theme sets any of them to give diagrams its look.
 */
export const DIAGRAM_TOKENS = {
    font: '--pp-diagram-font',
    fontSize: '--pp-diagram-font-size',
    // Sequence diagrams: the participants' names, and the messages between
    // them. Each falls back to the diagram font.
    actorFont: '--pp-diagram-actor-font',
    messageFont: '--pp-diagram-message-font',
    messageFontSize: '--pp-diagram-message-font-size',
    background: '--pp-diagram-background',
    fill: '--pp-diagram-node-fill',
    fill2: '--pp-diagram-node-fill-2',
    fill3: '--pp-diagram-node-fill-3',
    border: '--pp-diagram-node-border',
    border2: '--pp-diagram-node-border-2',
    border3: '--pp-diagram-node-border-3',
    line: '--pp-diagram-line',
    text: '--pp-diagram-text',
    text2: '--pp-diagram-text-2',
    classText: '--pp-diagram-class-text',
    title: '--pp-diagram-title',
    member: '--pp-diagram-member',
    annotation: '--pp-diagram-annotation',
    method: '--pp-diagram-method',
    note: '--pp-diagram-note-border',
    radius: '--pp-diagram-radius',
    series1: '--pp-diagram-series-1',
    series2: '--pp-diagram-series-2',
    series3: '--pp-diagram-series-3',
    series4: '--pp-diagram-series-4',
    series5: '--pp-diagram-series-5',
} as const;

export type DiagramTokens = Record<keyof typeof DIAGRAM_TOKENS, string>;

/** Reads the diagram tokens as they resolve on an element (the page root by default). */
export function readDiagramTokens(element: Element = document.documentElement): DiagramTokens {
    const style = getComputedStyle(element);
    const out = {} as DiagramTokens;
    for (const [key, token] of Object.entries(DIAGRAM_TOKENS) as [keyof DiagramTokens, string][]) {
        out[key] = style.getPropertyValue(token).trim();
    }
    return out;
}

/**
 * Mermaid needs colours it can parse and mix. A token can hold any CSS colour
 * (color-mix, oklch, a var()), so each one is resolved by the browser to rgb
 * first.
 */
export function resolveColor(value: string, fallback = '#808080'): string {
    if (!value) return fallback;
    if (typeof document === 'undefined') return value;
    const probe = document.createElement('span');
    probe.style.color = value;
    if (!probe.style.color) return fallback;
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return toHex(resolved) ?? fallback;
}

function toHex(rgb: string): string | null {
    const hex = (channels: number[]) => '#' + channels.map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')).join('');
    const match = rgb.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/);
    if (match) return hex(match.slice(1, 4).map(Number));
    // A color-mix() token resolves to color(srgb r g b), with channels from 0 to 1.
    const srgb = rgb.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
    if (srgb) return hex(srgb.slice(1, 4).map((n) => Number(n) * 255));
    return rgb.startsWith('#') ? rgb : null;
}

function isDark(hex: string): boolean {
    const n = parseInt(hex.slice(1, 7), 16);
    if (Number.isNaN(n)) return true;
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
}

/** The corner radius, in pixels, that diagram shapes take. */
export function diagramRadius(tokens: DiagramTokens): number {
    const radius = parseFloat(tokens.radius);
    return Number.isFinite(radius) && radius > 0 ? radius : 0;
}

/** Mermaid's theme variables, every one taken from a diagram token. */
export function mermaidThemeVariables(tokens: DiagramTokens): Record<string, string | boolean> {
    const c = (value: string) => resolveColor(value);
    const background = c(tokens.background);
    const fill = c(tokens.fill), fill2 = c(tokens.fill2), fill3 = c(tokens.fill3);
    const border = c(tokens.border), border2 = c(tokens.border2), border3 = c(tokens.border3);
    const line = c(tokens.line), text = c(tokens.text), text2 = c(tokens.text2);
    const classText = c(tokens.classText), note = c(tokens.note);
    const series = [tokens.series1, tokens.series2, tokens.series3, tokens.series4, tokens.series5].map(c);
    const vars: Record<string, string | boolean> = {
        primaryColor: fill,
        primaryTextColor: text,
        primaryBorderColor: border,
        lineColor: line,
        secondaryColor: fill2,
        tertiaryColor: fill3,
        background,
        mainBkg: fill,
        secondBkg: fill2,
        tertiaryBkg: fill3,
        secondaryBorderColor: border2,
        tertiaryBorderColor: border3,
        secondaryTextColor: text,
        tertiaryTextColor: text2,
        textColor: text,
        nodeTextColor: text,
        fontFamily: tokens.font || 'monospace',
        fontSize: tokens.fontSize || '14px',
        darkMode: isDark(background),
        classText,
        nodeBkg: fill,
        nodeBorder: border,
        clusterBkg: fill2,
        clusterBorder: note,
        defaultLinkColor: line,
        titleColor: text,
        edgeLabelBackground: fill,
        actorBkg: fill,
        actorBorder: border,
        actorTextColor: text,
        actorLineColor: line,
        signalColor: line,
        signalTextColor: text,
        labelBoxBkgColor: fill,
        labelBoxBorderColor: border,
        labelTextColor: text,
        loopTextColor: text,
        noteBorderColor: note,
        noteBkgColor: fill2,
        noteTextColor: text,
        activationBorderColor: border,
        activationBkgColor: fill,
        sequenceNumberColor: fill,
        labelColor: text,
        altBackground: fill2,
        pieTitleTextSize: '16px',
        pieTitleTextColor: text,
        pieSectionTextSize: '14px',
        pieSectionTextColor: text,
        pieLegendTextSize: '14px',
        pieLegendTextColor: text,
        pieStrokeColor: line,
        pieStrokeWidth: '2px',
        pieOpacity: '1',
    };
    for (let i = 0; i < 8; i++) {
        const colour = series[i % series.length];
        vars[`git${i}`] = colour;
        vars[`gitBranchLabel${i}`] = colour;
        vars[`fillType${i}`] = [fill, fill2, fill3][i % 3];
    }
    for (let i = 1; i <= 12; i++) {
        vars[`pie${i}`] = series[(i - 1) % series.length];
    }
    return vars;
}

/** The full Mermaid configuration: layout settings, and the theme from the tokens. */
export function mermaidConfig(tokens: DiagramTokens, overrides: Partial<MermaidConfig> = {}): MermaidConfig {
    const font = tokens.font || 'monospace';
    const actorFont = tokens.actorFont || font;
    const messageFont = tokens.messageFont || font;
    const fontSize = parseFloat(tokens.fontSize) || 14;
    const messageFontSize = parseFloat(tokens.messageFontSize) || fontSize;
    return {
        startOnLoad: false,
        securityLevel: 'loose',
        theme: 'base',
        // The sequence renderer copies the top-level fontSize (Mermaid's
        // default is 16) over its actor, note and message sizes, so the
        // theme's sizes never reached it. Set it to the message size: the
        // labels then measure and draw at the size the theme gave.
        fontSize: messageFontSize,
        themeVariables: mermaidThemeVariables(tokens),
        elk: {
            mergeEdges: false,
            nodePlacementStrategy: 'BRANDES_KOEPF',
            cycleBreakingStrategy: 'DEPTH_FIRST',
            forceNodeModelOrder: false,
            considerModelOrder: 'NODES_AND_EDGES',
        },
        flowchart: {
            useMaxWidth: true,
            htmlLabels: true,
            curve: 'linear',
            padding: 15,
            nodeSpacing: 50,
            rankSpacing: 50,
            defaultRenderer: 'elk',
        },
        // A participant is drawn once, at the top: its line runs down the
        // diagram, so a second box at the foot says nothing new. Boxes grow to
        // fit their names, which Mermaid measures in the actor font.
        sequence: {
            diagramMarginX: 50,
            diagramMarginY: 10,
            actorMargin: 60,
            width: 120,
            height: 44,
            boxMargin: 10,
            boxTextMargin: 5,
            noteMargin: 10,
            messageMargin: 40,
            mirrorActors: false,
            actorFontFamily: actorFont,
            actorFontSize: fontSize,
            actorFontWeight: 600,
            messageFontFamily: messageFont,
            messageFontSize: messageFontSize,
            noteFontFamily: font,
            noteFontSize: messageFontSize,
            bottomMarginAdj: 1,
            useMaxWidth: true,
            rightAngles: false,
            showSequenceNumbers: false,
        },
        class: {
            arrowMarkerAbsolute: false,
            dividerMargin: 10,
            padding: 5,
            textHeight: 10,
            defaultRenderer: 'elk',
            useMaxWidth: true,
            hideEmptyMembersBox: true,
        },
        state: {
            dividerMargin: 10,
            sizeUnit: 5,
            padding: 5,
            textHeight: 10,
            titleShift: -15,
            noteMargin: 10,
            forkWidth: 70,
            forkHeight: 7,
            miniPadding: 2,
            fontSizeFactor: 5.02,
            labelHeight: 16,
            edgeLengthFactor: '20',
            compositTitleSize: 35,
            radius: diagramRadius(tokens),
            defaultRenderer: 'elk',
            useMaxWidth: true,
        },
        er: {entityPadding: 15, minEntityWidth: 100, minEntityHeight: 75, fontSize: 12, useMaxWidth: true},
        pie: {useMaxWidth: true, textPosition: 0.75},
        requirement: {useMaxWidth: true},
        gitGraph: {
            diagramPadding: 8,
            mainBranchName: 'main',
            mainBranchOrder: 0,
            showCommitLabel: true,
            showBranches: true,
            rotateCommitLabel: true,
        },
        c4: {
            useMaxWidth: true,
            personFontFamily: font,
            messageFontFamily: font,
        },
        ...overrides,
    } as MermaidConfig;
}
