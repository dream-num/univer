---
name: univer-embed-presets
description: >-
  Embed Univer Sheets or Docs in a web app with createUniver and official
  presets: install @univerjs/presets plus preset packages, merge locales,
  import CSS, mount into a container, create a workbook or document, and
  dispose on unmount. Use when integrating or scaffolding a Univer editor.
---

# Embed Univer with presets

References: root `README.md` quick start, `presets/README.md`,
https://docs.univer.ai/guides/sheets/getting-started/installation,
https://docs.univer.ai/guides/sheets/getting-started/lifecycle.

## Sheets (browser + bundler)

```bash
pnpm add @univerjs/presets @univerjs/preset-sheets-core
```

```html
<div id="app" style="height: 100vh"></div>
```

```ts
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import UniverPresetSheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US'
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets'
import '@univerjs/preset-sheets-core/lib/index.css'

const { univer, univerAPI } = createUniver({
  locale: LocaleType.EN_US,
  locales: {
    [LocaleType.EN_US]: mergeLocales(UniverPresetSheetsCoreEnUS),
  },
  presets: [
    UniverSheetsCorePreset({
      container: 'app',
    }),
  ],
})

univerAPI.createWorkbook({})
```

This uses open-source packages only; no commercial license or Server SDK is
required for the core editor.

## Docs

Install `@univerjs/preset-docs-core` (and drawing / hyper-link / thread-comment
presets as needed). Compose the same way with `UniverDocsCorePreset` and its
locale + CSS. See `presets/packages/preset-docs-core/`.

## Rules that keep integrations working

- Keep coordinated `@univerjs/*` packages on the **same version**.
- Merge locale resources for every enabled language and every preset you load.
- Import each preset’s `lib/index.css`.
- Register a plugin through a **preset or** the `plugins` option — not both.
- In React/Vue/etc., keep the `univer` instance and call `univer.dispose()` when
  the host unmounts.
- Prefer presets for normal apps. Use manual Plugin Mode only when you need
  precise plugin selection (see README “compose plugins manually”).

## Optional feature presets

Sheets feature presets live under `presets/packages/` (filter, sort, table,
data-validation, drawing, find-replace, hyper-link, note, thread-comment,
conditional-formatting). Add the package, merge its locales, import its CSS,
and include its preset factory in `presets: [...]`.

## Docs

- https://docs.univer.ai/guides/sheets/getting-started/installation
- https://docs.univer.ai/guides/docs/getting-started/installation
- https://univer.ai/compare/ (open-source vs commercial coverage)
