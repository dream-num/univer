---
name: univer-plugin-dev
description: >-
  Write Univer feature and UI plugins: Plugin subclass, DependentOn, lifecycle
  hooks, commands/mutations, interceptors, Facade extensions, and pairing
  logic vs UI packages. Use when adding or extending Sheets/Docs capabilities
  in this monorepo or a consuming app.
---

# Writing plugins and extensions

References: root `README.md` architecture sections,
`packages/sheets-filter/src/plugin.ts`, `packages/sheets-filter-ui/src/plugin.ts`,
`docs/CONTRIBUTING-FACADE.md`, `docs/NAMING_CONVENTION.md`,
https://docs.univer.ai/guides/sheets/getting-started/installation (Plugin Mode).

## Split logic and UI

| Concern | Owns | Example |
|---------|------|---------|
| Feature plugin | Rules, models, commands, mutations, services | `@univerjs/sheets-filter` |
| UI plugin | Panels, menus, shortcuts, components | `@univerjs/sheets-filter-ui` |

Keep content rules out of UI packages and UI wiring out of feature packages.
Cooperate through public services, commands, and documented extension points.

## Minimal plugin shape

```ts
import type { Dependency } from '@univerjs/core'
import { DependentOn, Inject, Injector, Plugin, touchDependencies, UniverInstanceType } from '@univerjs/core'
import { UniverSheetsPlugin } from '@univerjs/sheets'

@DependentOn(UniverSheetsPlugin)
export class UniverSheetsExamplePlugin extends Plugin {
  static override type = UniverInstanceType.UNIVER_SHEET
  static override pluginName = 'SHEET_EXAMPLE_PLUGIN'
  // packageName / version from package.json in real packages

  constructor(@Inject(Injector) protected readonly _injector: Injector) {
    super()
  }

  override onStarting(): void {
    ;([/* services, controllers */] as Dependency[]).forEach((d) => this._injector.add(d))
  }

  override onReady(): void {
    touchDependencies(this._injector, [/* eager deps */])
  }
}
```

- Declare runtime deps with `@DependentOn(...)` so the plugin service can order
  startup.
- Use lifecycle stages (`onStarting`, `onReady`, …) for registration vs content
  vs UI initialization.
- Register disposables so commands, listeners, and components clean up on
  dispose.

## Commands, undo, and interceptors

Cross-feature edits (for example inserting a row inside a filter range) compose
base mutations with each feature’s related changes and undo data. Prefer the
shared command/interceptor and reference-range mechanisms over ad-hoc mutation
of another plugin’s private state. See the README command-composition and
interceptor sections and the filter controllers under
`packages/sheets-filter/`.

## UI foundation

- `@univerjs/design` — shared components/styles
- `@univerjs/ui` — menus, shortcuts, panels, component registration
- `@univerjs/icons` — icons

Register components/icons and contribute menus through these extension points
(see `packages/sheets-filter-ui/src/controllers/components.controller.ts`).

## Facade extensions

Ship Facade classes/methods for anything application code should call. Follow
`docs/CONTRIBUTING-FACADE.md` (JSDoc, chaining, `Async` naming, expose via
`univerAPI`). Document public APIs; do not treat internal services as stable
unless `docs/API_STABILITY.md` says so.

## Manual registration (Plugin Mode)

When not using presets, construct `Univer`, register plugins in dependency
order, then obtain Facade. The README “compose plugins manually” block lists
the Sheets Core browser stack. Prefer presets unless you need that control.

## Naming and packaging

Follow `docs/NAMING_CONVENTION.md` and keep package versions aligned across the
workspace. New packages typically live under `packages/` with matching
`-ui` companions when they have UI.
