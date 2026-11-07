// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {registerIconLibrary} from '@awesome.me/webawesome/dist/components/icon/library.js';
import systemLibrary from '@awesome.me/webawesome/dist/components/icon/library.system.js';
import {bootstrapSystemIcons} from './system-icons.js';

const svgURI = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/**
 * useBootstrapIcons makes `<wa-icon name="...">` draw Bootstrap icons. An
 * icon in inline is drawn from that SVG; every other name loads
 * `<baseURL>/<name>.svg`, from a folder the site ships. Printing Press pages
 * name Bootstrap icons, and a static site must not fetch icons from a CDN.
 *
 * It also gives Web Awesome's own controls (details chevrons, close buttons,
 * checks) the Bootstrap glyphs, so they match the icons around them. A system
 * icon with no Bootstrap glyph keeps the Web Awesome one.
 */
export function useBootstrapIcons(baseURL: string, inline: Record<string, string> = {}): void {
    const base = baseURL.replace(/\/+$/, '');
    registerIconLibrary('default', {
        resolver: (name: string) => {
            const svg = inline[name];
            return svg ? svgURI(svg) : `${base}/${name}.svg`;
        },
    });
    registerIconLibrary('system', {
        resolver: (name, family, variant, autoWidth) => {
            const svg = bootstrapSystemIcons[name];
            return svg ? svgURI(svg) : systemLibrary.resolver(name, family, variant, autoWidth);
        },
        mutator: systemLibrary.mutator,
    });
}
