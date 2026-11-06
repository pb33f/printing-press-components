// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

import '@awesome.me/webawesome/dist/components/icon/icon.js';
import {html} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {LightElement} from '../base/light-element.js';
import {iconForNodeType} from './node-icons.js';

/** The sizes a model icon comes in. Each one is a theme token. */
export type ModelIconSize = 'tiny' | 'small' | 'smaller' | 'medium' | 'large' | 'huge';

/** The colours a model icon comes in. Each one is a theme token. */
export type ModelIconColor = 'primary' | 'secondary' | 'inverse' | 'font' | 'warning' | 'polymorphic' | 'error' | 'filtered';

/**
 * `<pp-model-icon icon="schemas" size="small">` is the icon for a model or
 * node type.
 */
@customElement('pp-model-icon')
export class ModelIcon extends LightElement {
    @property() icon = '';
    @property() size: ModelIconSize = 'medium';
    @property() color: ModelIconColor = 'primary';

    render() {
        return html`<wa-icon name=${iconForNodeType(this.icon)} data-fresh=${this.icon} class="pp-model-icon__icon ${this.size} ${this.color}"></wa-icon>`;
    }
}
