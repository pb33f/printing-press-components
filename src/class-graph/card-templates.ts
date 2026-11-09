// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import {html, nothing, type TemplateResult} from 'lit';
import type {ClassGraphClass, ClassGraphMember} from './model.js';

/*
 * The class card template. One function draws every class card. The default
 * below draws a top line (the annotations), then a body holding the class
 * name and the property and method rows; a theme may register its own. Templates only write markup and class
 * names: every colour, border, radius, font and shadow comes from tokens in
 * components.css. The graph measures each card after it draws, so a template
 * may write any markup at any size.
 */

/** A class card template draws one class. */
export type ClassCardTemplate = (cls: ClassGraphClass) => TemplateResult;

const VISIBILITY_NAMES: Readonly<Record<string, string>> = {
    '+': 'public',
    '-': 'private',
    '#': 'protected',
    '~': 'package',
};

/**
 * classCardHeader is the top line of a card: its annotations, such as
 * object or interface. Themes add the «» marks and the case with CSS. It is
 * empty when the class has no annotations.
 */
export function classCardHeader(cls: ClassGraphClass): TemplateResult | typeof nothing {
    const annotations = cls.annotations ?? [];
    if (annotations.length === 0) return nothing;
    return html`<div class="pp-class-card__top">
        ${annotations.map((a) => html`<span class="pp-class-card__annotation">${a}</span>`)}
    </div>`;
}

/** How many enum values a chip shows before it counts the rest. */
export const CLASS_CARD_ENUM_VALUES = 3;

/** The arrow a linked type ends with. The legend shows the same one. */
export const CLASS_CARD_LINK_ARROW = '\u2192';

/**
 * classCardChips are the small quiet marks after a property name: format,
 * enum values, nullable, read-only, write-only, deprecated and discriminator.
 * An enum with many values shows the first few and a count; its title holds
 * them all.
 */
export function classCardChips(member: ClassGraphMember): TemplateResult | typeof nothing {
    const chips: TemplateResult[] = [];
    const chip = (kind: string, text: string, title?: string) =>
        html`<span class="pp-class-card__chip pp-class-card__chip--${kind}" title=${title ?? nothing}>${text}</span>`;
    if (member.format) chips.push(chip('format', member.format, `format: ${member.format}`));
    const values = member.enum ?? [];
    if (values.length > 0) {
        const shown = values.slice(0, CLASS_CARD_ENUM_VALUES).join(' \u00b7 ');
        const rest = values.length - CLASS_CARD_ENUM_VALUES;
        chips.push(chip('enum', rest > 0 ? `${shown} +${rest}` : shown, `enum: ${values.join(', ')}`));
    }
    if (member.nullable) chips.push(chip('nullable', 'nullable'));
    if (member.readOnly) chips.push(chip('read-only', 'read-only'));
    if (member.writeOnly) chips.push(chip('write-only', 'write-only'));
    if (member.deprecated) chips.push(chip('deprecated', 'deprecated'));
    if (member.discriminator) chips.push(chip('discriminator', 'discriminator'));
    if (chips.length === 0) return nothing;
    return html`<span class="pp-class-card__chips">${chips}</span>`;
}

/**
 * classCardTypeLink is a type that names another class. It is a button, so
 * it takes keyboard focus; the graph pans to the class it names.
 */
export function classCardTypeLink(text: string, ref: string): TemplateResult {
    return html`<button type="button" class="pp-class-card__type-link" data-ref=${ref}
        title=${`Show ${ref}`}>${text}<span class="pp-class-card__link-arrow" aria-hidden="true">${CLASS_CARD_LINK_ARROW}</span></button>`;
}

/**
 * classCardType is the type at the end of a row. A type that names a class
 * in the diagram is a link; a union links each variant that does.
 */
export function classCardType(member: ClassGraphMember): TemplateResult | typeof nothing {
    if (!member.type) return nothing;
    const variants = member.variants ?? [];
    if (variants.length > 0 && variants.some((v) => v.ref)) {
        return html`<span class="pp-class-card__member-type pp-class-card__member-type--linked">${variants.map((v, i) => html`${i > 0
            ? html`<span class="pp-class-card__type-sep"> | </span>` : nothing}${v.ref
            ? classCardTypeLink(v.type, v.ref)
            : html`<span class="pp-class-card__type-part">${v.type}</span>`}`)}</span>`;
    }
    if (member.ref) {
        return html`<span class="pp-class-card__member-type pp-class-card__member-type--linked">${classCardTypeLink(member.type, member.ref)}</span>`;
    }
    return html`<span class="pp-class-card__member-type">${member.type}</span>`;
}

/**
 * classCardMember is one property or method row. A schema property starts
 * with a dot: filled when required, a ring when optional. Then come the name,
 * the chips and the type. Any other row keeps the UML visibility mark.
 */
export function classCardMember(member: ClassGraphMember, role: 'property' | 'method'): TemplateResult {
    const classes = ['pp-class-card__member', `pp-class-card__member--${role}`];
    if (member.static) classes.push('pp-class-card__member--static');
    if (member.abstract) classes.push('pp-class-card__member--abstract');
    if (member.presence) classes.push(`pp-class-card__member--${member.presence}`);
    if (member.deprecated) classes.push('pp-class-card__member--deprecated');
    const name = role === 'method' ? `${member.name}(${member.parameters ?? ''})` : member.name;
    const visibility = member.visibility ?? '';
    let lead: TemplateResult | typeof nothing = nothing;
    if (member.presence) {
        lead = html`<span class="pp-class-card__presence pp-class-card__presence--${member.presence}"
            role="img" aria-label=${member.presence} title=${member.presence}></span>`;
    } else if (visibility) {
        lead = html`<span class="pp-class-card__visibility" title=${VISIBILITY_NAMES[visibility] ?? visibility}>${visibility}</span>`;
    }
    return html`<div class=${classes.join(' ')}>
        ${lead}
        <span class="pp-class-card__member-name">${name}</span>
        ${classCardChips(member)}
        ${classCardType(member)}
    </div>`;
}

/** The marks a legend explains: the ones the diagram uses. */
export interface ClassGraphLegendMarks {
    required: boolean;
    optional: boolean;
    link: boolean;
}

/** classGraphLegendMarks finds which marks a set of classes uses. */
export function classGraphLegendMarks(classes: readonly ClassGraphClass[]): ClassGraphLegendMarks {
    const marks: ClassGraphLegendMarks = {required: false, optional: false, link: false};
    for (const cls of classes) {
        for (const m of [...(cls.properties ?? []), ...(cls.methods ?? [])]) {
            if (m.presence === 'required') marks.required = true;
            if (m.presence === 'optional') marks.optional = true;
            if (m.ref || m.variants?.some((v) => v.ref)) marks.link = true;
        }
    }
    return marks;
}

/**
 * classGraphLegend is one line that explains the row marks the diagram uses.
 * It is empty when the diagram uses none, as with data from an older server.
 */
export function classGraphLegend(marks: ClassGraphLegendMarks): TemplateResult | typeof nothing {
    if (!marks.required && !marks.optional && !marks.link) return nothing;
    return html`<div class="pp-class-graph__legend" aria-label="Legend">
        ${marks.required ? html`<span class="pp-class-graph__legend-item"><span class="pp-class-card__presence pp-class-card__presence--required" aria-hidden="true"></span>required</span>` : nothing}
        ${marks.optional ? html`<span class="pp-class-graph__legend-item"><span class="pp-class-card__presence pp-class-card__presence--optional" aria-hidden="true"></span>optional</span>` : nothing}
        ${marks.link ? html`<span class="pp-class-graph__legend-item"><span class="pp-class-graph__legend-link" aria-hidden="true">${CLASS_CARD_LINK_ARROW}</span>links to class</span>` : nothing}
    </div>`;
}

/** defaultClassCardTemplate is the built-in card, so a theme can wrap it. */
export const defaultClassCardTemplate: ClassCardTemplate = (cls) => {
    const props = cls.properties ?? [];
    const methods = cls.methods ?? [];
    const more = cls.moreProperties ?? 0;
    const kind = cls.kind && cls.kind !== 'class' ? ` pp-class-card--${cls.kind}` : '';
    return html`<div class="pp-class-card${kind}">
        ${classCardHeader(cls)}
        <div class="pp-class-card__body">
            <div class="pp-class-card__name">${cls.name}</div>
            ${props.length > 0 || more > 0 ? html`<div class="pp-class-card__section pp-class-card__section--properties">
                ${props.map((p) => classCardMember(p, 'property'))}
                ${more > 0 ? html`<div class="pp-class-card__more">+${more} more properties</div>` : nothing}
            </div>` : nothing}
            ${methods.length > 0 ? html`<div class="pp-class-card__section pp-class-card__section--methods">
                ${methods.map((m) => classCardMember(m, 'method'))}
            </div>` : nothing}
        </div>
    </div>`;
};

let template: ClassCardTemplate = defaultClassCardTemplate;

/**
 * registerClassCardTemplate sets the template every class card is drawn
 * with. It returns the template it replaced, so a caller can put it back.
 * Class graphs use it from their next layout.
 */
export function registerClassCardTemplate(next: ClassCardTemplate): ClassCardTemplate {
    const previous = template;
    template = next;
    return previous;
}

/** classCardTemplate gives the template class cards are drawn with now. */
export function classCardTemplate(): ClassCardTemplate {
    return template;
}
