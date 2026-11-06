// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {LitElement} from 'lit';

/**
 * LightElement is the base of every Printing Press component. It renders
 * into the element itself, not a shadow root, so page and theme CSS style
 * it like any other markup.
 *
 * Light DOM has no slots. The nodes an author puts inside the element are
 * taken out before the first render and kept in `authored`; a template places
 * them where a slot would have been.
 */
export class LightElement extends LitElement {
    /** The nodes the element held before its first render. */
    protected authored: Node[] = [];

    private captured = false;

    protected createRenderRoot(): HTMLElement {
        return this;
    }

    connectedCallback(): void {
        if (!this.captured) {
            this.captured = true;
            this.authored = Array.from(this.childNodes);
            for (const node of this.authored) {
                this.removeChild(node);
            }
        }
        super.connectedCallback();
    }

    /** The text the author put inside the element, trimmed. */
    protected authoredText(): string {
        return this.authored.map((node) => node.textContent ?? '').join('').trim();
    }
}
