// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/button/button.js';
import {html} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';

/**
 * `<pp-terminal-example>` shows a command with a copy button. Set `command`,
 * or write the command inside the element.
 */
@customElement('pp-terminal-example')
export class TerminalExample extends LightElement {
    @property() command = '';

    connectedCallback(): void {
        super.connectedCallback();
        if (!this.command) {
            this.command = this.authoredText();
        }
    }

    private copy() {
        void navigator.clipboard?.writeText(this.command.trim());
    }

    render() {
        return html`<wa-button class="pp-terminal-example__copy" appearance="outlined" size="small" @click=${this.copy}>copy</wa-button><pre>${this.command}</pre>`;
    }
}
