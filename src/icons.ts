// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {registerIconLibrary} from '@awesome.me/webawesome/dist/components/icon/library.js';

/**
 * useBootstrapIcons makes `<wa-icon name="...">` draw Bootstrap icons. An
 * icon in inline is drawn from that SVG; every other name loads
 * `<baseURL>/<name>.svg`, from a folder the site ships. Printing Press pages
 * name Bootstrap icons, and a static site must not fetch icons from a CDN.
 */
export function useBootstrapIcons(baseURL: string, inline: Record<string, string> = {}): void {
    const base = baseURL.replace(/\/+$/, '');
    registerIconLibrary('default', {
        resolver: (name: string) => {
            const svg = inline[name];
            return svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : `${base}/${name}.svg`;
        },
    });
}
