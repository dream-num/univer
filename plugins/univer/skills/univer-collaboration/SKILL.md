---
name: univer-collaboration
description: >-
  Enable Univer real-time collaboration with Server SDK concepts: mutations,
  changesets, operational transformation, revisions, identity, permissions, and
  Worktree draft review. Use when wiring multi-user editing, history, or
  agent draft workflows on top of Univer content models.
---

# Collaboration

References: root `README.md` (Server SDK / shared content models),
https://docs.univer.ai/server/collaboration/overview,
https://docs.univer.ai/blog/ot,
https://docs.univer.ai/ai/worktree.

## What this repository vs Server SDK owns

This monorepo’s Web SDK defines **content models, commands, and mutations**.
Real-time collaboration, revision history, and Office file import/export are
provided by the separately distributed **Server SDK** and related commercial
modules. They reuse the same snapshots and mutation conventions as the Web SDK.

Do not invent a custom sync protocol that bypasses changesets/OT if the product
should interoperate with Univer collaboration.

## Shared model

1. **Commands** orchestrate edits; **mutations** describe content changes.
2. Collaboration packages mutations into **changesets**, applies **OT** to
   concurrent edits, and tracks confirmed revisions and snapshots.
3. History can rebuild a revision from a snapshot plus later changesets.
4. Unit snapshots (`IWorkbookData`, `IDocumentData`, and commercial unit types)
   stay serializable so browser editors, backends, and agents share one format.

## Integration checklist

- Host **identity and permissions** in your application; Server SDK integrates
  with them rather than replacing your auth.
- Persist and serve **snapshots + changesets** through your storage, following
  the Collaboration SDK overview.
- Keep Web SDK clients on a release line compatible with the collaboration
  server you deploy.
- For file round-trips, use Exchange (XLSX/DOCX/PPTX ↔ Univer snapshots); that
  path is separate from live collaboration but feeds the same units.

## Agent / Worktree drafts

With collaboration and Web capabilities composed, agents can edit an isolated
**Worktree** draft over several rounds, then hand it to a human to review,
merge, or reopen. The draft still uses the same snapshots, mutations, and
revision conventions. See https://docs.univer.ai/ai/worktree.

## Reference application

[Univer Workspace](https://github.com/dream-num/univer-workspace) shows editors,
collaboration, file capabilities, agents, and human review in one self-hostable
app. Prefer its patterns over ad-hoc sync when building a full workspace.

## Docs

- https://docs.univer.ai/server/collaboration/overview
- https://docs.univer.ai/blog/ot
- https://docs.univer.ai/server/import-export/node
