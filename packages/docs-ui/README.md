# @univerjs/docs-ui

[![npm version](https://img.shields.io/npm/v/@univerjs/docs-ui?style=flat-square)](https://npmjs.com/package/@univerjs/docs-ui)
[![license](https://img.shields.io/npm/l/@univerjs/docs-ui?style=flat-square)](https://npmjs.com/package/@univerjs/docs-ui)
[![downloads](https://img.shields.io/npm/dm/@univerjs/docs-ui?style=flat-square)](https://npmjs.com/package/@univerjs/docs-ui)

`@univerjs/docs-ui` provides the editor UI layer for Univer Docs, including selection rendering, clipboard support, menus, and document interaction services.

## Package Overview

| Package | UMD global | CSS | Locales | Facade entry | Worker entry |
| --- | --- | :---: | :---: | :---: | :---: |
| `@univerjs/docs-ui` | `UniverDocsUi` | Yes | Yes | Yes | No |

## Installation

```sh
pnpm add @univerjs/docs-ui
# or
npm install @univerjs/docs-ui
```

## Usage

Start with the [integration setup](https://docs.univer.ai/) for your document type, including its required plugins, styles, and locale resources. The snippet below assumes that setup is complete.

```ts
import '@univerjs/docs-ui/lib/index.css';
import EnUS from '@univerjs/docs-ui/locale/en-US';
import { UniverDocsUIPlugin } from '@univerjs/docs-ui';

univer.registerPlugin(UniverDocsUIPlugin);

// Merge EnUS into your Univer locale map when this package contributes UI text.
```

## Integration Notes

- Import `@univerjs/docs-ui/facade` when using this package through Univer Facade APIs.
- The Review ribbon filters changes by author and insertion or deletion. Accept and Reject move to the next visible change. Their menus also handle a single change or the displayed set. The Reviewing Pane uses the same filters.
- In the document body, Enter creates a paragraph, Shift+Enter inserts a manual line break, and Ctrl+Enter (Command+Enter on macOS) inserts a manual page break. Tab inserts a tab in ordinary text. Lists and tables keep their contextual Tab behavior.
- In the Review panel, focus a change and press the Up or Down arrow key to move between visible revisions. The editor selects the text or deletion anchor in its own story, including imported header and footer changes.
- Expand the DOCX compatibility report in the Review panel to see which source items require review in Word and where they occur in the original file.

## Resources

- [Documentation](https://docs.univer.ai)
- [NPM package](https://npmjs.com/package/@univerjs/docs-ui)
- [GitHub repository](https://github.com/dream-num/univer)
