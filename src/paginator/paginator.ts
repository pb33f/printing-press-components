// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/icon/icon.js';
import '@awesome.me/webawesome/dist/components/format-number/format-number.js';
import {html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';
import {PaginatorFirstPage, PaginatorLastPage, PaginatorNextPage, PaginatorPreviousPage} from './events.js';

/**
 * `<pp-paginator>` is a page bar: first, previous, the page, the range, next
 * and last. It does not hold the items; it sends an event for each button and
 * the owner moves the page.
 */
@customElement('pp-paginator')
export class Paginator extends LightElement {
    @property({type: Number}) currentPage = 1;
    @property({type: Number}) totalPages = 0;
    @property({type: Number}) totalItems = 0;
    @property({type: Number}) itemsPerPage = 20;
    @property() label = 'Problems';

    /** The index of the first item on the page. */
    rangeStart(): number {
        return Math.max(0, this.currentPage * this.itemsPerPage - this.itemsPerPage);
    }

    /** The index after the last item on the page. */
    rangeEnd(): number {
        return Math.max(0, Math.min(this.rangeStart() + this.itemsPerPage, this.totalItems));
    }

    private send(name: string, allowed: boolean) {
        if (allowed) {
            this.dispatchEvent(new CustomEvent(name, {composed: true}));
        }
    }

    render() {
        if (this.totalItems === 0) {
            return nothing;
        }
        const first = this.currentPage <= 1;
        const last = this.currentPage >= this.totalPages;
        const hide = this.totalItems <= this.itemsPerPage;
        return html`<div class="pp-paginator__bar${hide ? ' hide' : ''}">
            <div>
                <wa-button appearance="plain" size="small" class="home" title="first page" ?disabled=${first} @click=${() => this.send(PaginatorFirstPage, !first)}><wa-icon name="chevron-double-left" label="First page"></wa-icon></wa-button>
                <wa-button appearance="plain" size="small" class="previous" title="previous page" ?disabled=${first} @click=${() => this.send(PaginatorPreviousPage, !first)}><wa-icon name="chevron-left" label="Previous page"></wa-icon></wa-button>
            </div>
            <div class="location" aria-current="page">Page <strong class="current-page">${this.currentPage}</strong> of <strong class="total-pages">${this.totalPages}</strong></div>
            <div class="result-range">${this.label} ${this.rangeStart() + 1} - ${this.rangeEnd()} of <strong class="total"><wa-format-number value=${this.totalItems}></wa-format-number></strong></div>
            <div>
                <wa-button appearance="plain" size="small" class="next" title="next page" ?disabled=${last} @click=${() => this.send(PaginatorNextPage, !last)}><wa-icon name="chevron-right" label="Next page"></wa-icon></wa-button>
                <wa-button appearance="plain" size="small" class="end" title="last page" ?disabled=${last} @click=${() => this.send(PaginatorLastPage, !last)}><wa-icon name="chevron-double-right" label="Last page"></wa-icon></wa-button>
            </div>
        </div>`;
    }
}
