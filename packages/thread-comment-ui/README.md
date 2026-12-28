# @univerjs/thread-comment-ui

[![npm version](https://img.shields.io/npm/v/@univerjs/thread-comment-ui?style=flat-square)](https://npmjs.com/package/@univerjs/thread-comment-ui)
[![license](https://img.shields.io/npm/l/@univerjs/thread-comment-ui?style=flat-square)](https://npmjs.com/package/@univerjs/thread-comment-ui)
[![downloads](https://img.shields.io/npm/dm/@univerjs/thread-comment-ui?style=flat-square)](https://npmjs.com/package/@univerjs/thread-comment-ui)

`@univerjs/thread-comment-ui` provides common thread comment UI components and services shared by Docs and Sheets integrations.

## Package Overview

| Package | UMD global | CSS | Locales | Facade entry | Worker entry |
| --- | --- | :---: | :---: | :---: | :---: |
| `@univerjs/thread-comment-ui` | `UniverThreadCommentUi` | Yes | Yes | No | No |

## Installation

```sh
pnpm add @univerjs/thread-comment-ui
# or
npm install @univerjs/thread-comment-ui
```

## Usage

Start with the [integration setup](https://docs.univer.ai/) for your document type, including its required plugins, styles, and locale resources. The snippet below assumes that setup is complete.

```ts
import '@univerjs/thread-comment-ui/lib/index.css';
import EnUS from '@univerjs/thread-comment-ui/locale/en-US';
import { UniverThreadCommentUIPlugin } from '@univerjs/thread-comment-ui';

univer.registerPlugin(UniverThreadCommentUIPlugin);

// Merge EnUS into your Univer locale map when this package contributes UI text.
```

## Integration Notes

Product-specific packages such as `@univerjs/sheets-thread-comment-ui` and `@univerjs/docs-thread-comment-ui` build on this shared UI layer.

Register optional host components with `univerAPI.registerComponent` before opening a comment view. `THREAD_COMMENT_EDITOR_TOOLS_COMPONENT` supplies the default editor with draft attachment selection, pending-upload state, and text insertion at its caret. It also works when a host editor forwards its props and reply ref to `ThreadCommentEditor`. `THREAD_COMMENT_ITEM_FOOTER_COMPONENT` renders below each saved root or reply and receives its IDs, attachment resource IDs, resolution state, and reply permission. A footer can query viewer-specific reactions through the thread-comment Facade and refresh when `CommentReactionsChanged` identifies its row.

Register `THREAD_COMMENT_LINK_COMPONENT` with a component that accepts `IThreadCommentLinkProps` to render inline links in saved comments and their reply previews. The component receives the original URL, its visible label and the IDs of the source comment, thread, unit and subunit. It can resolve a file name for the current reader and should stop link clicks from activating the comment. The default view renders explicit hyperlinks and leaves plain URLs as text. Hosts can use `findCommentLinks(text)` on pasted plain text to match the same HTTP and HTTPS URLs. Each match gives the original URL and its UTF-16 slice boundaries, with an exclusive end.

## Resources

- [Documentation](https://docs.univer.ai)
- [NPM package](https://npmjs.com/package/@univerjs/thread-comment-ui)
- [GitHub repository](https://github.com/dream-num/univer)
