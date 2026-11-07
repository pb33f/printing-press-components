// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, LitElement, PropertyValues, TemplateResult} from 'lit';

/**
 * ownerOf names the component whose template wrote an element: the nearest
 * component above it, unless a pp-slot comes first, whose owner it shares.
 * A component that has not rendered yet still holds its authored children,
 * so they share that component's own owner. `page` is the page itself.
 */
export function ownerOf(element: Element): string {
    let node = element.parentElement;
    while (node) {
        if (node.localName === 'pp-slot') {
            return node.getAttribute('data-pp-owner') ?? 'page';
        }
        if (node instanceof LightElement) {
            return node.hasUpdated ? node.localName : ownerOf(node);
        }
        node = node.parentElement;
    }
    return 'page';
}

/**
 * LightElement is the base of every Printing Press component. It renders
 * into the element itself, not a shadow root, so page and theme CSS style
 * it like any other markup.
 *
 * Light DOM has no slots. The nodes an author puts inside the element are
 * taken out before the first render and kept in `authored`; `slotted()` gives
 * a template those nodes, wrapped in `<pp-slot>`, where a slot would have
 * been. `<pp-slot>` draws no box. Its `data-pp-owner` names the component
 * whose template wrote the content, or `page` when the page did, so the
 * content is styled where it was written, as slotted content was.
 *
 * A component whose children are data, not content, sets `keepChildren`, and
 * its children stay where they are.
 *
 * Each element carries `data-pp-owner` too: the component that rendered it,
 * or `page`. Styles use it to treat a component rendered inside another the
 * way a shadow host inside a shadow root was treated.
 *
 * A server can write a component's rendered markup into the page, so the page
 * looks right before any script runs. It marks the element `data-pp-ssr`.
 * Those children are the component's own output, not authored content: they
 * stay in place until the first render, which replaces them in the same task,
 * so nothing moves. A component that needs data before it can render that
 * same markup says so in `canReplaceServerMarkup`.
 */
export class LightElement extends LitElement {
    /** True when the element's children stay in place, for components that read them as data. */
    protected static keepChildren = false;

    /** The nodes the element held before its first render. */
    protected authored: Node[] = [];

    private captured = false;

    protected createRenderRoot(): HTMLElement {
        if ((this.constructor as typeof LightElement).keepChildren) {
            // Lit owns everything from its start marker to the end of the
            // element, and clears it on re-render. A marker first in the
            // element ends Lit's range there, so the children, and any added
            // later, are left alone.
            const end = document.createComment('pp-render-end');
            this.prepend(end);
            this.renderOptions.renderBefore = end;
        }
        return this;
    }

    /** True when the server wrote this element's rendered markup (`data-pp-ssr`). */
    protected get serverRendered(): boolean {
        return this.hasAttribute('data-pp-ssr');
    }

    /**
     * Whether the component can render now in place of its server markup. A
     * component that waits for data returns false until the data is there;
     * until then the server markup stays.
     */
    protected canReplaceServerMarkup(): boolean {
        return true;
    }

    protected shouldUpdate(changed: PropertyValues): boolean {
        if (!this.hasUpdated && this.serverRendered && !this.canReplaceServerMarkup()) {
            return false;
        }
        return super.shouldUpdate(changed);
    }

    protected update(changed: PropertyValues): void {
        if (!this.hasUpdated && this.serverRendered) {
            this.replaceChildren();
        }
        super.update(changed);
    }

    connectedCallback(): void {
        if (!this.captured) {
            this.captured = true;
            if (!(this.constructor as typeof LightElement).keepChildren && !this.serverRendered) {
                this.authored = Array.from(this.childNodes);
                for (const node of this.authored) {
                    this.removeChild(node);
                }
            }
        }
        super.connectedCallback();
        if (!this.hasAttribute('data-pp-owner')) {
            // A component's template finishes its update before the next
            // microtask, so by then the owner can be told.
            queueMicrotask(() => this.setAttribute('data-pp-owner', ownerOf(this)));
        }
    }

    /**
     * The authored nodes for one slot, wrapped in `<pp-slot>`. With no name,
     * the nodes that name no slot; with a name, the elements whose `slot`
     * attribute is that name.
     */
    protected slotted(name?: string): TemplateResult {
        const nodes = this.authored.filter((node) => {
            const slot = node instanceof Element ? node.getAttribute('slot') : null;
            return name ? slot === name : !slot;
        });
        return html`<pp-slot name=${name ?? 'default'} data-pp-owner=${ownerOf(this)}>${nodes}</pp-slot>`;
    }

    /** The text the author put inside the element, trimmed. */
    protected authoredText(): string {
        return this.authored.map((node) => node.textContent ?? '').join('').trim();
    }
}
