// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/tag/tag.js';
import {html} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';

const shortLabels: Record<string, string> = {
    GET: 'GET', POST: 'POST', PUT: 'PUT', DELETE: 'DEL', PATCH: 'PAT',
    OPTIONS: 'OPT', HEAD: 'HEAD', TRACE: 'TRC', QUERY: 'QRY',
};

/** The Web Awesome tag variant for an HTTP method. */
export function methodVariant(method: string): 'success' | 'brand' | 'danger' | 'warning' | 'neutral' {
    switch (method.toLowerCase()) {
        case 'get':
            return 'success';
        case 'post':
        case 'put':
        case 'query':
            return 'brand';
        case 'delete':
            return 'danger';
        case 'patch':
            return 'warning';
        default:
            return 'neutral';
    }
}

/**
 * `<pp-http-method method="post">` is an HTTP method badge. `large`, `tiny`
 * and `micro` change its size; `mode="nav-naked"` draws the short label as
 * coloured text.
 */
@customElement('pp-http-method')
export class HttpMethod extends LightElement {
    @property() method = 'GET';
    @property({type: Boolean}) lower = false;
    @property({type: Boolean}) large = false;
    @property({type: Boolean}) tiny = false;
    @property({type: Boolean}) micro = false;
    @property({reflect: true}) mode: '' | 'nav-naked' = '';

    render() {
        const method = this.method.toLowerCase();
        if (this.mode === 'nav-naked') {
            const upper = this.method.toUpperCase();
            return html`<span class="pp-http-method__naked ${method}">${shortLabels[upper] ?? upper}</span>`;
        }
        let size = 'medium';
        if (this.large) {
            size = 'large';
        }
        if (this.tiny || this.micro) {
            size = 'small';
        }
        const classes = `pp-http-method__tag ${size}${this.micro ? ' micro' : ''} ${method}`;
        return html`<wa-tag variant=${methodVariant(this.method)} appearance="outlined" size=${size} class=${classes}>${this.lower ? method : this.method.toUpperCase()}</wa-tag>`;
    }
}
