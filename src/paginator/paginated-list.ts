// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';
import './paginator.js';

/**
 * `<pp-paginated-list .values=${items}>` shows one page of items with a
 * `<pp-paginator>` above them, and moves the page itself.
 */
@customElement('pp-paginated-list')
export class PaginatedList extends LightElement {
    @property({attribute: false}) values: unknown[] = [];
    @property({type: Number}) currentPage = 1;
    @property({type: Number}) itemsPerPage = 20;
    @property() label = '';

    private get totalPages(): number {
        return Math.ceil((this.values?.length ?? 0) / this.itemsPerPage);
    }

    protected willUpdate() {
        if (this.currentPage > this.totalPages) {
            this.currentPage = Math.max(1, this.totalPages);
        }
    }

    private go(page: number) {
        this.currentPage = Math.min(Math.max(1, page), Math.max(1, this.totalPages));
    }

    render() {
        const values = this.values ?? [];
        if (values.length === 0) {
            return html`<div class="no-values"></div>`;
        }
        const start = (this.currentPage - 1) * this.itemsPerPage;
        return html`<pp-paginator
                .currentPage=${this.currentPage}
                .totalPages=${this.totalPages}
                .totalItems=${values.length}
                .itemsPerPage=${this.itemsPerPage}
                label=${this.label || nothing}
                @paginatorFirstPage=${() => this.go(1)}
                @paginatorPreviousPage=${() => this.go(this.currentPage - 1)}
                @paginatorNextPage=${() => this.go(this.currentPage + 1)}
                @paginatorLastPage=${() => this.go(this.totalPages)}></pp-paginator>
            <div class="pp-paginated-list__values">${values.slice(start, start + this.itemsPerPage)}</div>`;
    }
}
