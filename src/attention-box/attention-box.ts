// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/callout/callout.js';
import '@awesome.me/webawesome/dist/components/icon/icon.js';
import {html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';

/** The kinds of attention box. `danger` draws as `error`. */
export type AttentionType = 'context' | 'info' | 'success' | 'question' | 'warning' | 'error' | 'danger';

const attentionIcons: Record<string, string> = {
    context: 'braces-asterisk',
    info: 'info-square',
    warning: 'exclamation-triangle',
    error: 'exclamation-square',
    success: 'check-square',
    question: 'question-square',
};

const attentionVariants: Record<string, 'brand' | 'neutral' | 'success' | 'warning' | 'danger'> = {
    context: 'neutral',
    info: 'brand',
    warning: 'warning',
    error: 'danger',
    success: 'success',
    question: 'neutral',
};

/**
 * `<pp-attention-box type="warning" headerText="Heads up">` is a callout
 * around the content written inside it.
 */
@customElement('pp-attention-box')
export class AttentionBox extends LightElement {
    @property() type: AttentionType = 'context';
    @property() headerText = '';

    render() {
        const type = this.type === 'danger' ? 'error' : (attentionIcons[this.type] ? this.type : 'context');
        return html`<div class="pp-attention-box__frame ${type}">
            <wa-callout variant=${attentionVariants[type]} appearance="outlined" class=${type}>
                <wa-icon slot="icon" name=${attentionIcons[type]} class=${this.headerText ? '' : 'noheader'}></wa-icon>
                ${this.headerText ? html`<strong>${this.headerText}</strong>` : nothing}
                ${this.slotted()}
            </wa-callout>
        </div>`;
    }
}
