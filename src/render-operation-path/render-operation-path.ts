// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, TemplateResult} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';

const parameterPattern = /\{([\w$.#/]+)\}/g;

/**
 * `<pp-render-operation-path path="/trains/{id}">` draws an operation path
 * with its slashes and parameters marked. `nowrap` keeps it on one line.
 */
@customElement('pp-render-operation-path')
export class RenderOperationPath extends LightElement {
    @property() path = '/';
    @property({type: Boolean}) nowrap = false;

    render() {
        const parts: TemplateResult[] = [];
        let last = 0;
        for (const match of this.path.matchAll(parameterPattern)) {
            parts.push(this.withSlashes(this.path.slice(last, match.index)));
            parts.push(html`<span class="bracket">{</span><span class="param">${match[1]}</span><span class="bracket">}</span>`);
            last = (match.index ?? 0) + match[0].length;
        }
        parts.push(this.withSlashes(this.path.slice(last)));
        if (this.nowrap) {
            return html`<div class="pp-render-operation-path__nowrap">${parts}</div>`;
        }
        return html`${parts}`;
    }

    private withSlashes(text: string): TemplateResult {
        const pieces = text.split('/');
        return html`${pieces.map((piece, index) => index === 0 ? piece : html`<span class="slash">/</span>${piece}`)}`;
    }
}
