// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/**
 * A class diagram as data. A server builds it beside the Mermaid text of the
 * same diagram, so both hold the same classes, members and relations.
 */
export interface ClassGraphData {
    /** The classes, in the order the Mermaid text writes them. */
    classes: ClassGraphClass[];
    relations: ClassGraphRelation[];
}

/** One class box. */
export interface ClassGraphClass {
    /** The class ID. Relations name classes by it. */
    id: string;
    /** The label to show. */
    name: string;
    /** `class`, `interface` or `abstract`. */
    kind?: string;
    annotations?: string[];
    properties?: ClassGraphMember[];
    /** How many properties the server left out. */
    moreProperties?: number;
    methods?: ClassGraphMember[];
    namespace?: string;
}

/** Says if a schema requires a property. */
export type ClassMemberPresence = 'required' | 'optional';

/** One member of a union type. */
export interface ClassGraphTypeRef {
    /** The variant as the union type writes it. */
    type: string;
    /** The ID of the class in this diagram the variant names. */
    ref?: string;
}

/**
 * One property or method row.
 *
 * For a schema property, `presence` is set, `name` and `type` are the plain
 * name and type, and the facts the Mermaid text packs into those strings are
 * fields of their own. For any other row, such as a method, `presence` is
 * absent and `name` and `type` are as Mermaid writes them.
 */
export interface ClassGraphMember {
    name: string;
    type?: string;
    /** The UML mark: `+` public, `-` private, `#` protected, `~` package. */
    visibility?: string;
    static?: boolean;
    abstract?: boolean;
    /** A method's parameters, as one string. */
    parameters?: string;
    /** Says if the schema requires the property. */
    presence?: ClassMemberPresence;
    /** The schema allows null. */
    nullable?: boolean;
    /** The schema format, such as `date-time`. */
    format?: string;
    /** Every enum value, in schema order. */
    enum?: string[];
    readOnly?: boolean;
    writeOnly?: boolean;
    deprecated?: boolean;
    discriminator?: boolean;
    /** The property is an array. */
    array?: boolean;
    /** The ID of the class in this diagram that `type` names. */
    ref?: string;
    /** The members of a union type, in the order `type` writes them. */
    variants?: ClassGraphTypeRef[];
}

/** The UML relations a class diagram draws. */
export type ClassRelationKind =
    | 'inheritance'
    | 'realization'
    | 'composition'
    | 'aggregation'
    | 'association'
    | 'dependency'
    | 'negation';

/** One line between two classes. */
export interface ClassGraphRelation {
    source: string;
    target: string;
    kind: ClassRelationKind;
    label?: string;
    cardinality?: string;
}

/** The marker shapes the relations use. */
export type ClassMarkerShape = 'triangle' | 'diamond-filled' | 'diamond-hollow' | 'arrow' | 'cross';

/** How one relation kind is drawn: its marker, the end it sits at, and whether the line is dashed. */
export interface ClassRelationStyle {
    marker: ClassMarkerShape;
    /** The end the marker sits at, where the Mermaid arrow puts it. */
    end: 'source' | 'target';
    dashed: boolean;
}

/**
 * The UML notation for each relation. Inheritance and realization end in a
 * hollow triangle, composition in a filled diamond, aggregation in a hollow
 * one, association and dependency in an open arrow, and negation in a cross.
 * Realization, dependency and negation are dashed.
 */
export const CLASS_RELATION_STYLES: Readonly<Record<ClassRelationKind, ClassRelationStyle>> = {
    inheritance: {marker: 'triangle', end: 'source', dashed: false},
    realization: {marker: 'triangle', end: 'target', dashed: true},
    composition: {marker: 'diamond-filled', end: 'source', dashed: false},
    aggregation: {marker: 'diamond-hollow', end: 'source', dashed: false},
    association: {marker: 'arrow', end: 'target', dashed: false},
    dependency: {marker: 'arrow', end: 'target', dashed: true},
    negation: {marker: 'cross', end: 'target', dashed: true},
};

/** relationStyle gives the notation for a kind; an unknown kind draws as an association. */
export function relationStyle(kind: string): ClassRelationStyle {
    return CLASS_RELATION_STYLES[kind as ClassRelationKind] ?? CLASS_RELATION_STYLES.association;
}
