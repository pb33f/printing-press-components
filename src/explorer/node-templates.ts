// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, nothing, type TemplateResult} from 'lit';
import '../model-icon/model-icon.js';
import '../http-method/http-method.js';
import '../render-operation-path/render-operation-path.js';
import type {GraphNode} from './model.js';
import type {GraphNodeContext, GraphNodeTemplate, GraphNodeView} from './node-view.js';

/*
 * The node templates. Each node kind has one function that draws its card.
 * The defaults below draw the pb33f node cards; a theme may register its own
 * function for any kind. Templates only write markup and class names: every
 * colour, border, radius, font and shadow comes from the --pp-graph-* tokens
 * in components.css.
 */

/** The key of the template used for a kind that has none of its own. */
export const DEFAULT_GRAPH_NODE_KIND = 'default';

const templates = new Map<string, GraphNodeTemplate>();

/**
 * registerGraphNodeTemplate sets the template for one node kind (a node
 * `type`, such as `schema` or `pathItem`), or for `default`, used by kinds
 * with no template. It returns the template it replaced, so a caller can put
 * it back. Explorers draw with the new template from their next render.
 */
export function registerGraphNodeTemplate(kind: string, template: GraphNodeTemplate): GraphNodeTemplate | undefined {
    const previous = templates.get(kind);
    templates.set(kind, template);
    return previous;
}

/** graphNodeTemplate gives the template for a node kind, falling back to `default`. */
export function graphNodeTemplate(kind: string): GraphNodeTemplate {
    return templates.get(kind) ?? templates.get(DEFAULT_GRAPH_NODE_KIND)!;
}

const numberFormat = new Intl.NumberFormat();

/** formatCount writes a count the way the reader's locale writes numbers. */
export function formatCount(value: number | string | undefined): string {
    if (value === undefined || value === '') return '';
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? numberFormat.format(n) : String(value);
}

/** graphBadge is a small count or value at the end of a row. */
export function graphBadge(value: unknown, required = false): TemplateResult {
    return html`<span class="pp-graph-badge${required ? ' pp-graph-badge--required' : ''}">${value}</span>`;
}

/** graphCode is a short code value, such as a type name. */
export function graphCode(value: unknown): TemplateResult {
    return html`<code class="pp-graph-code">${value}</code>`;
}

/** graphIcon is a model icon inside a node. The header icon is `title`; row icons are `row`. */
export function graphIcon(icon: string, place: 'title' | 'row' = 'row', color?: string): TemplateResult {
    const cls = place === 'title' ? 'pp-graph-node__icon' : 'pp-graph-node__row-icon';
    return html`<pp-model-icon class=${cls} color=${color ?? (place === 'title' ? 'secondary' : 'primary')} size="small" icon=${icon}></pp-model-icon>`;
}

/** graphHeader is the first row of a card: the kind's icon, the title and any controls. */
export function graphHeader(icon: string, title: unknown, controls: unknown = nothing): TemplateResult {
    return html`<div class="pp-graph-node__row pp-graph-node__header">${graphIcon(icon, 'title')}<span class="pp-graph-node__title">${title}</span>${controls}</div>`;
}

/** graphRow is one detail row of a card. With `chevron`, it starts with the `>` mark. */
export function graphRow(content: unknown, chevron = true): TemplateResult {
    return html`<div class="pp-graph-node__row">${chevron ? html`<span class="pp-graph-node__chevron">&nbsp;&gt;</span>` : nothing}${content}</div>`;
}

/** graphCountRow is a detail row that counts the entries of a map or list. */
function countRow(icon: string, label: string, value: Record<string, unknown> | unknown[] | undefined): TemplateResult | typeof nothing {
    if (!value) return nothing;
    return graphRow(html`${graphIcon(icon)} ${label} ${graphBadge(Object.keys(value).length)}`);
}

// typeCodes writes a schema type, or each type of a type list, as code.
function typeCodes(schema: any): TemplateResult | typeof nothing {
    if (!schema || typeof schema !== 'object' || '$ref' in schema || !schema.type) return nothing;
    if (Array.isArray(schema.type)) return html`${schema.type.map((t: string) => html`${graphCode(t)} `)}`;
    return graphCode(schema.type);
}

// arrayIndex writes a node's place in its parent list, as [n].
function arrayIndex(node: GraphNode): TemplateResult | typeof nothing {
    if (node.arrayIndex === undefined || node.arrayIndex < 0) return nothing;
    return html`<span class="pp-graph-node__index">[${node.arrayIndex}]</span>`;
}

// slashed writes a media type or path with its slashes marked, so a theme can colour them.
function slashed(label: string): TemplateResult {
    const parts = label.split('/');
    return html`${parts.map((part, i) => html`${i > 0 ? html`<span class="pp-graph-node__slash">/</span>` : nothing}${part}`)}`;
}

function requiredRow(): TemplateResult {
    return graphRow(html`<wa-icon class="pp-graph-node__required-icon" name="asterisk"></wa-icon> <span class="pp-graph-node__required">Required</span>`);
}

function deprecatedRow(): TemplateResult {
    return graphRow(html`<wa-icon class="pp-graph-node__warn-icon" name="exclamation-triangle"></wa-icon> <span class="pp-graph-node__deprecated">Deprecated</span>`);
}

function embeddedSchema(title: string, schema: unknown, view: GraphNodeView, ctx: GraphNodeContext): TemplateResult {
    return html`<div class="pp-graph-node__row"><span class="pp-graph-node__chevron pp-graph-node__chevron--open">&nbsp;&#8675;</span> ${title}</div>
        <div class="pp-graph-node__embedded">${schemaRows(schema, view, ctx, true)}</div>`;
}

// --- schema --------------------------------------------------------------

function countExamples(examples: unknown): number {
    if (!examples) return 0;
    if (Array.isArray(examples)) return examples.length;
    if (typeof examples === 'object') return Object.keys(examples as object).length;
    return 1;
}

function schemaExampleCount(schema: any): number {
    if (!schema || typeof schema !== 'object') return 0;
    return countExamples(schema.examples) + (schema.example !== undefined ? 1 : 0);
}

function needsNoExamples(schema: any): boolean {
    const hasEnum = Array.isArray(schema.enum) && schema.enum.length > 0;
    const isBoolean = schema.type === 'boolean' || (Array.isArray(schema.type) && schema.type.length === 1 && schema.type[0] === 'boolean');
    return Boolean(hasEnum || isBoolean || schema.default !== undefined);
}

function allHaveExamples(values: unknown[]): boolean {
    if (values.length === 0) return false;
    return values.every((value: any) => value && !('$ref' in value) && (needsNoExamples(value) || schemaExampleCount(value) > 0));
}

/** The rows of a schema card. `embedded` leaves out the header, for a schema drawn inside another node. */
function schemaRows(schemaValue: unknown, view: GraphNodeView, ctx: GraphNodeContext, embedded: boolean): TemplateResult[] {
    const schema = (schemaValue && typeof schemaValue === 'object' ? schemaValue : {}) as any;
    const rows: TemplateResult[] = [];
    if (!embedded) {
        rows.push(graphHeader('schema', html`${view.label || 'Schema'} ${typeCodes(schema)}`, ctx.dependentToggle()));
    }
    if (schema.title) rows.push(graphRow(schema.title));
    if (schema.properties) {
        const required = Array.isArray(schema.required) ? schema.required.length : 0;
        rows.push(graphRow(html`Properties ${required > 0 ? graphBadge(`*${required}`, true) : nothing}${graphBadge(Object.keys(schema.properties).length)}`));
    }
    if (schema.anyOf || schema.oneOf || schema.allOf) {
        let count = 0;
        const kinds: TemplateResult[] = [];
        for (const key of ['anyOf', 'oneOf', 'allOf']) {
            if (schema[key]) {
                count += schema[key].length;
                kinds.push(html`${graphCode(key)} `);
            }
        }
        rows.push(graphRow(html`${graphIcon('polymorphic', 'row', 'polymorphic')}<span class="pp-graph-node__poly">Polymorphic ${kinds}</span>${graphBadge(count)}`));
    }
    if (!embedded && view.node.isPoly && view.node.polyType) {
        rows.push(graphRow(html`${graphIcon('polymorphic', 'row', 'polymorphic')}<span class="pp-graph-node__poly">Poly${arrayIndex(view.node)} ${graphCode(view.node.polyType)}</span>`));
    }
    if (ctx.hideExamples) return rows;

    const parent = embedded ? undefined : ctx.nodeMap.get(view.node.parentId);
    const parentExamples = parent?.instance ? schemaExampleCount(parent.instance) : 0;
    const own = schemaExampleCount(schema);
    const props = schema.properties ? Object.values(schema.properties) : [];
    const poly = [...(schema.anyOf || []), ...(schema.oneOf || []), ...(schema.allOf || [])];
    const childrenCover = allHaveExamples(props) || allHaveExamples(poly);
    const renderable = own > 0 || (parentExamples > 0 && !childrenCover);
    if (renderable) {
        rows.push(graphRow(html`${graphIcon('example')} Examples ${graphBadge(own > 0 ? own : parentExamples)}`));
    } else if (!childrenCover) {
        rows.push(graphRow(html`${graphIcon('noExample', 'row', 'warning')}<span class="pp-graph-node__poly">No Examples</span>`, false));
    }
    return rows;
}

// --- path items ----------------------------------------------------------

const methods = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'];

function operationStats(op: any): TemplateResult {
    const stat = (icon: string, n: number) => html`${graphIcon(icon, 'row', 'secondary')} (${n})`;
    return html`${op.parameters ? stat('parameters', op.parameters.length) : nothing}${op.responses ? stat('responses', Object.keys(op.responses).length) : nothing}${op.servers ? stat('servers', op.servers.length) : nothing}`;
}

// --- the default templates -----------------------------------------------

const statusClass = (code: number): string => {
    if (!code) return 'pending';
    if (code < 400) return 'ok';
    if (code < 500) return 'client';
    return 'server';
};

const defaults: Record<string, GraphNodeTemplate> = {
    [DEFAULT_GRAPH_NODE_KIND]: (view, ctx) => {
        const node = view.node;
        const count = node.isArray ? node.arrayValues : (node.propertyCount && node.propertyCount > 0 ? node.propertyCount : undefined);
        return ctx.card(html`<div class="pp-graph-node__row pp-graph-node__header pp-graph-node__header--compact">
            ${graphIcon(node.type, 'title')}<span class="pp-graph-node__title">${view.label}</span>
            ${count !== undefined ? graphBadge(formatCount(count)) : nothing}${ctx.dependentToggle()}</div>`);
    },

    document: (view, ctx) => {
        const doc = view.instance ?? {};
        return ctx.card([
            graphHeader('document', 'OpenAPI Document'),
            doc.version ? graphRow(html`${graphIcon('version')} Version ${graphBadge(doc.version)}`) : nothing,
            doc.components ? graphRow(html`${graphIcon('components')} Components ${graphBadge(formatCount(doc.components))}`) : nothing,
            doc.paths ? graphRow(html`${graphIcon('paths')} Paths ${graphBadge(formatCount(doc.paths))}`) : nothing,
            doc.tags ? graphRow(html`${graphIcon('tags')} Tags ${graphBadge(doc.tags)}`) : nothing,
            doc.security ? graphRow(html`${graphIcon('security')} Security Schemes ${graphBadge(doc.security)}`) : nothing,
            doc.servers ? graphRow(html`${graphIcon('servers')} Servers ${graphBadge(doc.servers)}`) : nothing,
        ]);
    },

    info: (view, ctx) => {
        const info = view.instance ?? {};
        return ctx.card([
            graphHeader('info', 'Information', ctx.dependentToggle()),
            info.title ? graphRow(info.title) : nothing,
            info.version ? graphRow(html`Version ${graphBadge(info.version)}`) : nothing,
        ]);
    },

    license: (view, ctx) => {
        const license = view.instance ?? {};
        return ctx.card([
            graphHeader('license', 'License'),
            license.name ? graphRow(license.name) : nothing,
            license.identifier ? graphRow(license.identifier) : (license.url ? graphRow(license.url) : nothing),
        ]);
    },

    contact: (view, ctx) => {
        const contact = view.instance ?? {};
        return ctx.card([graphHeader('contact', 'Contact'), contact.name ? graphRow(contact.name) : nothing]);
    },

    tag: (view, ctx) => ctx.card([
        graphHeader('tag', html`Tag ${arrayIndex(view.node)}`),
        view.label ? graphRow(view.label) : nothing,
    ]),

    server: (view, ctx) => {
        const server = view.instance ?? {};
        return ctx.card([
            graphHeader('server', html`Server ${arrayIndex(view.node)}`),
            server.url ? graphRow(html`${graphIcon('link')} <a class="pp-graph-node__link" href=${server.url}>${server.url}</a>`) : nothing,
            server.variables ? graphRow(html`${graphIcon('serverVariable')} Variables ${graphBadge(Object.keys(server.variables).length)}`) : nothing,
        ]);
    },

    components: (view, ctx) => {
        const c = view.instance ?? {};
        return ctx.card([
            graphHeader('components', 'Components', ctx.dependentToggle()),
            countRow('schema', 'Schemas', c.schemas),
            countRow('parameter', 'Parameters', c.parameters),
            countRow('responses', 'Responses', c.responses),
            countRow('requestBody', 'Request Bodies', c.requestBodies),
            countRow('callback', 'Callbacks', c.callbacks),
            countRow('header', 'Headers', c.headers),
            countRow('links', 'Links', c.links),
            countRow('securityScheme', 'Security Schemes', c.securitySchemes),
            countRow('example', 'Examples', c.examples),
            countRow('pathItem', 'Path Items', c.pathItems),
        ]);
    },

    schema: (view, ctx) => ctx.card(schemaRows(view.instance, view, ctx, false)),

    securityScheme: (view, ctx) => {
        const scheme = view.instance ?? {};
        return ctx.card([
            graphHeader('securityScheme', view.label, ctx.dependentToggle()),
            scheme.type ? graphRow(scheme.type) : nothing,
            scheme.flows ? graphRow(html`Flows ${graphBadge(Object.keys(scheme.flows).length)}`) : nothing,
        ]);
    },

    parameter: (view, ctx) => {
        const param = view.instance ?? {};
        return ctx.card([
            graphHeader('parameter', html`${view.label}${arrayIndex(view.node)} ${typeCodes(param.schema)}`, ctx.dependentToggle()),
            param.name ? graphRow(html`Name: <span class="pp-graph-node__name">${param.name}</span>`) : nothing,
            param.in ? graphRow(html`In: ${graphCode(param.in)}`) : nothing,
            param.required ? requiredRow() : nothing,
            param.deprecated ? deprecatedRow() : nothing,
            countRow('mediaType', 'Media Types', param.content),
        ]);
    },

    header: (view, ctx) => {
        const header = view.instance ?? {};
        return ctx.card([
            graphHeader('header', html`${view.label} ${typeCodes(header.schema)}`, ctx.dependentToggle()),
            header.style ? graphRow(html`Style: ${graphCode(header.style)}`) : nothing,
            header.required ? requiredRow() : nothing,
            header.deprecated ? deprecatedRow() : nothing,
            countRow('mediaType', 'Media Types', header.content),
            header.schema ? embeddedSchema('Header Schema', header.schema, view, ctx) : nothing,
        ]);
    },

    requestBody: (view, ctx) => {
        const body = view.instance ?? {};
        return ctx.card([
            graphHeader('requestBody', slashed(view.label), ctx.dependentToggle()),
            body.required ? requiredRow() : nothing,
            countRow('mediaType', 'Media Types', body.content),
        ]);
    },

    mediaType: (view, ctx) => {
        const media = view.instance ?? {};
        return ctx.card([
            graphHeader('mediaType', html`${slashed(view.label)} ${typeCodes(media.schema)}`, ctx.dependentToggle()),
            countRow('encoding', 'Encoding', media.encoding),
            media.schema ? embeddedSchema('Media Type Schema', media.schema, view, ctx) : nothing,
        ]);
    },

    response: (view, ctx) => {
        const response = view.instance ?? {};
        return ctx.card([
            graphHeader('response', html`<span class="pp-graph-status pp-graph-status--${statusClass(parseInt(view.label, 10))}">${view.label}</span>`, ctx.dependentToggle()),
            countRow('mediaType', 'Media Types', response.content),
            countRow('header', 'Headers', response.headers),
            countRow('link', 'Links', response.links),
        ]);
    },

    link: (view, ctx) => {
        const link = view.instance ?? {};
        return ctx.card([
            graphHeader('link', view.label, ctx.dependentToggle()),
            link.operationId ? graphRow(html`Operation ID: ${graphCode(link.operationId)}`) : nothing,
            link.operationRef ? graphRow(html`Operation Ref: ${graphCode(link.operationRef)}`) : nothing,
            link.server?.url ? graphRow(html`Server: <a class="pp-graph-node__link" href=${link.server.url}>${link.server.url}</a>`) : nothing,
            countRow('mediaType', 'Link Parameters', link.parameters),
        ]);
    },

    callback: (view, ctx) => {
        const callback = view.instance ?? {};
        const expressions = Object.keys(callback).filter((key) => !key.startsWith('x-')).length;
        return ctx.card([
            graphHeader('callback', view.label),
            Object.keys(callback).length > 0 ? graphRow(html`${graphIcon('pathItem')} Expressions ${graphBadge(expressions)}`) : nothing,
        ]);
    },

    pathItem: (view, ctx) => {
        const item = view.instance ?? {};
        return ctx.card([
            html`<div class="pp-graph-node__row pp-graph-node__header">${graphIcon('pathItem', 'title')}<pp-render-operation-path class="pp-graph-node__title" path=${view.label}></pp-render-operation-path>${ctx.dependentToggle()}</div>`,
            ...methods.filter((m) => item[m]).map((m) => graphRow(html`<pp-http-method method=${m.toUpperCase()} tiny></pp-http-method>${item[m].$ref ? nothing : operationStats(item[m])}`, false)),
            countRow('parameters', 'Path Parameters', item.parameters),
            countRow('servers', 'Path Servers', item.servers),
        ]);
    },

    operation: (view, ctx) => {
        const op = view.instance ?? {};
        return ctx.card([
            html`<div class="pp-graph-node__row pp-graph-node__header">${graphIcon('operation', 'title')}<pp-http-method class="pp-graph-node__title" method=${view.label} tiny></pp-http-method>${ctx.dependentToggle()}</div>`,
            op.operationId ? graphRow(html`ID: ${graphCode(op.operationId)}`) : nothing,
            countRow('callbacks', 'Callbacks', op.callbacks),
            countRow('parameters', 'Parameters', op.parameters),
            countRow('servers', 'Servers', op.servers),
            countRow('responses', 'Responses', op.responses),
            countRow('security', 'Security Reqs', op.security),
            countRow('tags', 'Tags', op.tags),
            op.deprecated ? deprecatedRow() : nothing,
        ]);
    },

    xml: (view, ctx) => {
        const xml = view.instance ?? {};
        return ctx.card([graphHeader('xml', 'XML'), xml.name ? graphRow(html`Name: ${graphCode(xml.name)}`) : nothing]);
    },
};

for (const [kind, template] of Object.entries(defaults)) {
    templates.set(kind, template);
}

/** defaultGraphNodeTemplate gives the built-in template for a kind, so a theme can wrap it. */
export function defaultGraphNodeTemplate(kind: string): GraphNodeTemplate {
    return defaults[kind] ?? defaults[DEFAULT_GRAPH_NODE_KIND];
}
