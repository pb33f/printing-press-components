// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/**
 * nodeIcons maps a model or node type, as Printing Press names them, to the
 * Bootstrap icon that stands for it. A type that is not listed draws as a
 * schema.
 */
const nodeIcons: Record<string, string> = {
    document: 'stars',
    schema: 'box',
    schemas: 'box',
    types: 'diagram-3',
    mediaType: 'code-slash',
    xml: 'code-slash',
    header: 'envelope',
    headers: 'envelope',
    example: 'chat-left-quote',
    examples: 'chat-left-quote',
    encoding: 'box-seam',
    requestBody: 'box-arrow-in-right',
    requestBodies: 'box-arrow-in-right',
    parameter: 'braces-asterisk',
    parameters: 'braces-asterisk',
    serverVariable: 'braces-asterisk',
    query: 'question-lg',
    cookie: 'cookie',
    link: 'link',
    links: 'link',
    response: 'box-arrow-left',
    responses: 'box-arrow-left',
    operation: 'gear-wide-connected',
    operations: 'gear-wide-connected',
    securityScheme: 'shield-lock',
    securitySchemes: 'shield-lock',
    security: 'shield-lock',
    callback: 'telephone-outbound',
    callbacks: 'telephone-outbound',
    pathItem: 'geo',
    pathItems: 'geo',
    server: 'hdd-network',
    servers: 'hdd-network',
    paths: 'compass',
    components: 'boxes',
    contact: 'person-circle',
    license: 'patch-check',
    upload: 'upload',
    info: 'info-square',
    tag: 'tag',
    tags: 'tags',
    version: 'award',
    extensions: 'plug',
    extension: 'plug',
    webhook: 'arrow-clockwise',
    webhooks: 'arrow-clockwise',
    noExample: 'exclamation-circle',
    polymorphic: 'diagram-3',
    error: 'x-square',
    warning: 'exclamation-triangle',
    'rolodex-dir': 'folder',
    'rolodex-file': 'journal-code',
    js: 'filetype-js',
    php: 'filetype-php',
    py: 'filetype-py',
    html: 'filetype-html',
    md: 'markdown',
    java: 'filetype-java',
    externalDocs: 'journals',
    rb: 'filetype-rb',
    'expand-node': 'node-plus',
    'pov-mode': 'binoculars',
};

/** iconForNodeType is the Bootstrap icon for a model or node type. */
export function iconForNodeType(type: string | undefined): string {
    return (type && nodeIcons[type]) || 'box';
}
