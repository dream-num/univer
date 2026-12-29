# @univerjs/sheets-sort

[![npm version](https://img.shields.io/npm/v/@univerjs/sheets-sort?style=flat-square)](https://npmjs.com/package/@univerjs/sheets-sort)
[![license](https://img.shields.io/npm/l/@univerjs/sheets-sort?style=flat-square)](https://npmjs.com/package/@univerjs/sheets-sort)
[![downloads](https://img.shields.io/npm/dm/@univerjs/sheets-sort?style=flat-square)](https://npmjs.com/package/@univerjs/sheets-sort)

`@univerjs/sheets-sort` adds the core sorting model, commands, and services for Univer Sheets.

## Package Overview

| Package | UMD global | CSS | Locales | Facade entry | Worker entry |
| --- | --- | :---: | :---: | :---: | :---: |
| `@univerjs/sheets-sort` | `UniverSheetsSort` | No | No | Yes | No |

## Installation

```sh
pnpm add @univerjs/sheets-sort
# or
npm install @univerjs/sheets-sort
```

## Usage

Start with the [integration setup](https://docs.univer.ai/) for your document type, including its required plugins, styles, and locale resources. The snippet below assumes that setup is complete.

```ts
import { UniverSheetsSortPlugin } from '@univerjs/sheets-sort';

univer.registerPlugin(UniverSheetsSortPlugin, {
    skipUnchangedSort: true,
});
```

`skipUnchangedSort` skips the reorder mutation and its interceptors when sorting leaves the row order unchanged. It defaults to `false` to preserve the existing behavior.

## Integration Notes

Use this package with `@univerjs/sheets-sort-ui` when users need sorting menus and panels.
- Import `@univerjs/sheets-sort/facade` when using this package through Univer Facade APIs.

## Resources

- [Documentation](https://docs.univer.ai)
- [NPM package](https://npmjs.com/package/@univerjs/sheets-sort)
- [GitHub repository](https://github.com/dream-num/univer)
