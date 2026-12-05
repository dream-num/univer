# @univerjs/docs

[![npm version](https://img.shields.io/npm/v/@univerjs/docs?style=flat-square)](https://npmjs.com/package/@univerjs/docs)
[![license](https://img.shields.io/npm/l/@univerjs/docs?style=flat-square)](https://npmjs.com/package/@univerjs/docs)
[![downloads](https://img.shields.io/npm/dm/@univerjs/docs?style=flat-square)](https://npmjs.com/package/@univerjs/docs)

`@univerjs/docs` provides the document data model and core rich-text operations for Univer Docs, independent of the UI layer.

## Package Overview

| Package | UMD global | CSS | Locales | Facade entry | Worker entry |
| --- | --- | :---: | :---: | :---: | :---: |
| `@univerjs/docs` | `UniverDocs` | No | No | Yes | Yes |

## Installation

```sh
pnpm add @univerjs/docs
# or
npm install @univerjs/docs
```

## Usage

Start with the [integration setup](https://docs.univer.ai/) for your document type, including its required plugins, styles, and locale resources. The snippet below assumes that setup is complete.

```ts
import { UniverDocsPlugin } from '@univerjs/docs';

univer.registerPlugin(UniverDocsPlugin);
```

### Worker usage

On the main thread, import `UniverDocsLayoutWorkerPlugin` from `@univerjs/docs`. Register it alongside `UniverDocsPlugin` and set `workerFactory` to a function that creates the layout worker.

In the worker entry, import `UniverDocsWorkerPlugin` from `@univerjs/docs/worker`:

```ts
import { UniverDocsWorkerPlugin } from '@univerjs/docs/worker';

univer.registerPlugin(UniverDocsWorkerPlugin);
```

## Integration Notes

- Import `@univerjs/docs/facade` when using this package through Univer Facade APIs.
- Use `document.getReviewedText('current')` to read the current text and `document.getReviewedText('original')` to reverse the pending changes in that text. Both include subsequent direct edits.
- `document.getTrackedChanges()` returns pending revisions in the main body. Pass a segment ID and an optional UTF-16 range to query another part of the document. Each result has a stable ID, its author, and `accept()` and `reject()` methods. Collection actions apply to the revisions returned by that query.
- `acceptAll()` and `rejectAll()` return one result per captured ID. A nested revision resolved by an earlier decision in the same call returns `success: true` and `result: 'invalidated'`. A revision whose content changed before the call returns an error and can be reviewed again with a fresh query.
- `document.setWriteMode('suggest')` enables tracked input for the local editor. `setReviewView()` and `setReviewFilter()` control local presentation. Hosts grant suggestion and review permissions independently.
- `document.getReviewCompatibilityReport()` lists imported DOCX items that require review in Word. Each entry identifies the source XML part and element kind, with a source ID or byte offset when available.
- Ordinary tracked edits use review schema 1. Tracked ordinary comment references, tracked Word annotation information marks and their archived decisions require schema 2. The document retains that requirement after a decision or historical restore. Older clients can read the document and must upgrade to write.
- `document.replyToRevision(id, text)` locates the pending change or its archived decision by ID. Supplying `segmentId` explicitly restricts the reply to that story.

## Resources

- [Documentation](https://docs.univer.ai)
- [NPM package](https://npmjs.com/package/@univerjs/docs)
- [GitHub repository](https://github.com/dream-num/univer)
