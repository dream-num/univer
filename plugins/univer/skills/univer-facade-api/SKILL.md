---
name: univer-facade-api
description: >-
  Drive Univer through the Facade API (univerAPI): wait for Steady lifecycle,
  create or restore workbooks, edit ranges and formulas, listen to events, and
  save snapshots. Use when application or agent code should read or write
  Sheets/Docs content without touching internal services.
---

# Facade API usage

References: root `README.md` (“Connect your application to editable content”),
`docs/CONTRIBUTING-FACADE.md`, `docs/API_STABILITY.md`,
https://docs.univer.ai/guides/sheets/getting-started/facade,
https://docs.univer.ai/reference/classes/univer.

## Prefer public Facade over internals

`univerAPI` (from `createUniver` or Plugin Mode) is the supported application
surface: workbooks, worksheets, ranges, formulas, and events. Do not call
injectable services from `@univerjs/*` packages unless you are extending Univer
itself and understand the API Stability Policy.

## Wait for Steady before first edits

After creating a workbook, wait until the lifecycle reaches `Steady` so formula
controllers are ready:

```ts
await new Promise<void>((resolve) => {
  if (univerAPI.getCurrentLifecycleStage() >= univerAPI.Enum.LifecycleStages.Steady) {
    resolve()
    return
  }
  const listener = univerAPI.addEvent(univerAPI.Event.LifeCycleChanged, ({ stage }) => {
    if (stage === univerAPI.Enum.LifecycleStages.Steady) {
      listener.dispose()
      resolve()
    }
  })
})
```

## Edit and read

```ts
const workbook = univerAPI.getActiveWorkbook()!
const sheet = workbook.getActiveSheet()

sheet.getRange('A1:D4').setValues([
  ['Item', 'Quantity', 'Unit price', 'Amount'],
  ['Seats', 2, 25, '=B2*C2'],
  ['Support', 1, 100, '=B3*C3'],
  ['Total', '', '', '=SUM(D2:D3)'],
])

sheet.getRange('B2').setValue(4)

univerAPI.getFormula().onCalculationResultApplied().then(() => {
  console.log(sheet.getRange('D4').getValue())
}).catch(console.error)
```

## Snapshots (persistence)

`workbook.save()` returns JSON including registered plugin data. Your app owns
storage. On later load, after initialization, restore **instead of** creating a
blank workbook:

```ts
const saved = localStorage.getItem('quotation')
if (saved) {
  univerAPI.createWorkbook(JSON.parse(saved))
}
```

Snapshot persistence is not XLSX import/export; file conversion uses separately
distributed Exchange / Server capabilities.

## Facade contribution conventions

When adding Facade methods in-repo (`docs/CONTRIBUTING-FACADE.md`):

- Document with JSDoc; expose symbols from `univerAPI`.
- Prefer synchronous APIs; name async methods with an `Async` suffix when needed.
- Chaining: `modify` → `this`, `create` → new instance, `delete` → `true/false`.
- Docs text-range edits that change length return boolean; re-resolve the range
  after a length-changing replace before further formatting.

## Headless / Node

Browser editors, Node Headless tasks, and Workers can reuse content plugins,
models, commands, and calculation. See
https://docs.univer.ai/guides/sheets/getting-started/node and
`docs/ISOMORPHIC.md`.
