# @pb33f/printing-press-components

Web components for [Printing Press](https://pb33f.io/printing-press/) docs
sites. They are built on [Lit](https://lit.dev) and the free edition of
[Web Awesome](https://webawesome.com), and they render in light DOM, so page
and theme CSS style them like any other markup.

## Components

| Tag | What it draws |
| --- | --- |
| `<pp-http-method method="post">` | An HTTP method badge. `large`, `tiny`, `micro`, `mode="nav-naked"`. |
| `<pp-render-operation-path path="/trains/{id}">` | An operation path with its parameters marked. `nowrap`. |
| `<pp-model-icon icon="schemas" size="small">` | The icon for a model or node type. |
| `<pp-attention-box type="warning" headerText="...">` | A callout around the content written inside it. |
| `<pp-paginator>` | A page bar. It sends `paginatorFirstPage`, `paginatorPreviousPage`, `paginatorNextPage` and `paginatorLastPage`. |
| `<pp-paginated-list .values=${items}>` | One page of items with a paginator above them. |
| `<pp-terminal-example .command=${cmd}>` | A command with a copy button. |

## Use

```js
import '@pb33f/printing-press-components';
import {useBootstrapIcons} from '@pb33f/printing-press-components/icons.js';

// Web Awesome icons load Bootstrap SVGs from a folder the site ships.
useBootstrapIcons('/static/icons');
```

Load `styles/components.css` in the page, after the Web Awesome theme CSS.

## Theming

Every colour, font and size in `styles/components.css` is a `--pp-*` token on
`:root`. The defaults are neutral. A theme sets the tokens in a stylesheet
loaded after `components.css`, and never needs to restyle a component.

## Writing a component

Extend `LightElement`. It renders into the element itself. Light DOM has no
slots: the nodes an author writes inside the element are in `this.authored`,
for the template to place.

## Licence

Apache-2.0.
