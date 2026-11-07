// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {afterEach, describe, expect, it} from 'vitest';
import {html} from 'lit';
import '../src/index.js';
import {LightElement} from '../src/base/light-element.js';

// A component that needs data before it can draw what the server wrote.
class SsrProbe extends LightElement {
    static properties = {label: {type: String}};
    declare label: string;

    constructor() {
        super();
        this.label = '';
    }

    protected canReplaceServerMarkup(): boolean {
        return this.label !== '';
    }

    render() {
        return html`<span class="probe">${this.label}</span>`;
    }
}
customElements.define('pp-ssr-probe', SsrProbe);
import {iconForNodeType, methodVariant} from '../src/index.js';
import type {AttentionBox, Paginator, RenderOperationPath, TerminalExample} from '../src/index.js';

async function mount<T extends HTMLElement>(markup: string): Promise<T> {
    document.body.innerHTML = markup;
    const element = document.body.firstElementChild as T & {updateComplete?: Promise<unknown>};
    await element.updateComplete;
    return element;
}

afterEach(() => {
    document.body.innerHTML = '';
});

describe('light DOM', () => {
    it('renders into the element, with no shadow root', async () => {
        const element = await mount<HTMLElement>('<pp-http-method method="post"></pp-http-method>');
        expect(element.shadowRoot).toBeNull();
        expect(element.querySelector('.pp-http-method__tag')?.textContent?.trim()).toBe('POST');
    });

    it('places the authored content where a slot would be', async () => {
        const box = await mount<AttentionBox>('<pp-attention-box type="warning" headerText="Heads up"><p>Read this.</p></pp-attention-box>');
        const callout = box.querySelector('wa-callout');
        expect(callout?.querySelector('strong')?.textContent).toBe('Heads up');
        expect(callout?.querySelector('p')?.textContent).toBe('Read this.');
        expect(box.querySelectorAll('p')).toHaveLength(1);
    });
});

describe('server-rendered markup', () => {
    it('keeps the markup the server wrote until the component can render it', async () => {
        const element = await mount<SsrProbe>('<pp-ssr-probe data-pp-ssr><span class="probe">Burgers</span></pp-ssr-probe>');
        const written = element.querySelector('.probe');
        expect(written?.textContent).toBe('Burgers');
        expect(element.querySelector('pp-slot')).toBeNull();

        element.label = 'Burgers';
        await element.updateComplete;
        expect(element.querySelectorAll('.probe')).toHaveLength(1);
        expect(element.querySelector('.probe')).not.toBe(written);
        expect(element.querySelector('.probe')?.textContent).toBe('Burgers');
    });

    it('replaces server markup at once when the component needs no data', async () => {
        const element = await mount('<pp-http-method method="GET" mode="nav-naked" data-pp-ssr><span class="pp-http-method__naked get">GET</span></pp-http-method>');
        expect(element.querySelectorAll('.pp-http-method__naked')).toHaveLength(1);
        expect(element.querySelector('.pp-http-method__naked')?.textContent).toBe('GET');
    });
});

describe('pp-http-method', () => {
    it('maps methods to tag variants', () => {
        expect(methodVariant('GET')).toBe('success');
        expect(methodVariant('post')).toBe('brand');
        expect(methodVariant('DELETE')).toBe('danger');
        expect(methodVariant('patch')).toBe('warning');
        expect(methodVariant('options')).toBe('neutral');
    });

    it('draws the short label in nav-naked mode', async () => {
        const element = await mount<HTMLElement>('<pp-http-method mode="nav-naked" method="delete"></pp-http-method>');
        expect(element.querySelector('.pp-http-method__naked')?.textContent).toBe('DEL');
    });
});

describe('pp-render-operation-path', () => {
    it('marks slashes and parameters', async () => {
        const element = await mount<RenderOperationPath>('<pp-render-operation-path path="/trains/{trainId}/seats"></pp-render-operation-path>');
        expect(element.querySelectorAll('.slash')).toHaveLength(3);
        expect(element.querySelector('.param')?.textContent).toBe('trainId');
        expect(element.textContent?.replace(/\s/g, '')).toBe('/trains/{trainId}/seats');
    });

    it('draws markup in a path as text', async () => {
        const element = await mount<RenderOperationPath>('<pp-render-operation-path></pp-render-operation-path>');
        element.path = '/x/<img src=x onerror=alert(1)>';
        await element.updateComplete;
        expect(element.querySelector('img')).toBeNull();
        expect(element.textContent).toContain('<img');
    });
});

describe('pp-model-icon', () => {
    it('names the Bootstrap icon for a type', async () => {
        expect(iconForNodeType('securitySchemes')).toBe('shield-lock');
        expect(iconForNodeType('not-a-type')).toBe('box');
        const element = await mount<HTMLElement>('<pp-model-icon icon="operation" size="small"></pp-model-icon>');
        const icon = element.querySelector('wa-icon');
        expect(icon?.getAttribute('name')).toBe('gear-wide-connected');
        expect(icon?.classList.contains('small')).toBe(true);
    });
});

describe('pp-paginator', () => {
    it('shows the range and sends an event for each button', async () => {
        const paginator = await mount<Paginator>('<pp-paginator></pp-paginator>');
        Object.assign(paginator, {currentPage: 2, totalPages: 3, totalItems: 45, itemsPerPage: 20, label: 'Problems'});
        await paginator.updateComplete;
        expect(paginator.querySelector('.result-range')?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Problems 21 - 40 of');
        const sent: string[] = [];
        for (const name of ['paginatorFirstPage', 'paginatorPreviousPage', 'paginatorNextPage', 'paginatorLastPage']) {
            paginator.addEventListener(name, () => sent.push(name));
        }
        for (const button of paginator.querySelectorAll('wa-button')) {
            (button as HTMLElement).click();
        }
        expect(sent).toEqual(['paginatorFirstPage', 'paginatorPreviousPage', 'paginatorNextPage', 'paginatorLastPage']);
    });
});

describe('pp-terminal-example', () => {
    it('takes the command from its content or its property', async () => {
        const fromContent = await mount<TerminalExample>('<pp-terminal-example>curl https://example.com</pp-terminal-example>');
        expect(fromContent.command).toBe('curl https://example.com');
        expect(fromContent.querySelector('pre')?.textContent).toBe('curl https://example.com');
        fromContent.command = 'curl -X POST https://example.com';
        await fromContent.updateComplete;
        expect(fromContent.querySelector('pre')?.textContent).toBe('curl -X POST https://example.com');
    });

    it('takes the command from server markup and keeps a native copy button', async () => {
        const fromServer = await mount<TerminalExample>(
            '<pp-terminal-example data-pp-ssr><button type="button" class="pp-terminal-example__copy">copy</button><pre>curl https://example.com/ssr</pre></pp-terminal-example>');
        expect(fromServer.command).toBe('curl https://example.com/ssr');
        expect(fromServer.querySelector('pre')?.textContent).toBe('curl https://example.com/ssr');
        expect(fromServer.querySelectorAll('button.pp-terminal-example__copy')).toHaveLength(1);
    });
});

describe('keepChildren', () => {
    it('leaves data children, and children added later, in place across renders', async () => {
        const {LightElement} = await import('../src/index.js');
        const {html} = await import('lit');
        class DataHolder extends LightElement {
            protected static keepChildren = true;
            static properties = {label: {}};
            label = 'one';
            render() {
                return html`<span class="label">${this.label}</span>`;
            }
        }
        customElements.define('test-data-holder', DataHolder);
        const element = await mount<DataHolder>('<test-data-holder><script type="application/json" class="data">{}</script></test-data-holder>');
        const later = document.createElement('script');
        later.className = 'added';
        element.appendChild(later);
        element.label = 'two';
        await element.updateComplete;
        expect(element.querySelector('.label')?.textContent).toBe('two');
        expect(element.querySelector('script.data')).not.toBeNull();
        expect(element.querySelector('script.added')).not.toBeNull();
    });
});

describe('slot owners', () => {
    it('names the component whose template wrote the slotted content, or the page', async () => {
        const {LightElement} = await import('../src/index.js');
        const {html} = await import('lit');
        class Wrapper extends LightElement {
            render() {
                return html`<div class="frame">${this.slotted()}</div>`;
            }
        }
        class Writer extends LightElement {
            render() {
                return html`<test-wrapper><a class="written">link</a></test-wrapper>`;
            }
        }
        customElements.define('test-wrapper', Wrapper);
        customElements.define('test-writer', Writer);

        const writer = await mount<Writer>('<test-writer></test-writer>');
        const wrapper = writer.querySelector('test-wrapper') as Wrapper;
        await wrapper.updateComplete;
        await Promise.resolve();
        expect(wrapper.querySelector('pp-slot')?.getAttribute('data-pp-owner')).toBe('test-writer');
        expect(wrapper.querySelector('pp-slot a.written')).not.toBeNull();
        expect(wrapper.getAttribute('data-pp-owner')).toBe('test-writer');

        const page = await mount<Wrapper>('<test-wrapper><p>from the page</p></test-wrapper>');
        expect(page.querySelector('pp-slot')?.getAttribute('data-pp-owner')).toBe('page');
    });
});
