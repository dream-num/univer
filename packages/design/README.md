# @univerjs/design

[![npm version](https://img.shields.io/npm/v/@univerjs/design?style=flat-square)](https://npmjs.com/package/@univerjs/design)
[![license](https://img.shields.io/npm/l/@univerjs/design?style=flat-square)](https://npmjs.com/package/@univerjs/design)
[![downloads](https://img.shields.io/npm/dm/@univerjs/design?style=flat-square)](https://npmjs.com/package/@univerjs/design)

`@univerjs/design` contains the shared React design components, tokens, styles, and locale resources used by Univer UI packages.

## Package Overview

| Package | UMD global | CSS | Locales | Facade entry | Worker entry |
| --- | --- | :---: | :---: | :---: | :---: |
| `@univerjs/design` | `UniverDesign` | Yes | Yes | No | No |

## Installation

```sh
pnpm add @univerjs/design
# or
npm install @univerjs/design
```

## Usage

```ts
import '@univerjs/design/lib/index.css';
import DesignEnUS from '@univerjs/design/locale/en-US';
```

## Integration Notes

For React 16.9 through 17, configure your bundler's `react-dom/client` alias to resolve to `@univerjs/design/compat/react-dom-client.cjs`. For React 16.9 through 16.13, also point `react/jsx-runtime` and `react/jsx-dev-runtime` to `@univerjs/design/compat/jsx-runtime.cjs`.

For a script-tag integration, load the Core UMD bundle and its dependencies before UniverDesign. Load `@univerjs/design/compat/react-umd.js` after the host provides the `React` and `ReactDOM` globals and before loading the Univer UMD bundles. React 19 hosts must also expose their `react-dom/client` renderer on `ReactDOM`.

When hydrating server-rendered components, pass matching explicit IDs for fields, field groups, accordions, panel sections, tooltips and command menus (including their groups and items). Pass a matching `name` to radio groups.

TypeScript projects pinned to the historical `@types/react@16.9` declarations can add `import type {} from '@univerjs/design/compat/react16.d.ts';` to an application declaration file. The latest React 16 type definitions already include these types.

## Resources

- [Documentation](https://docs.univer.ai)
- [NPM package](https://npmjs.com/package/@univerjs/design)
- [GitHub repository](https://github.com/dream-num/univer)
