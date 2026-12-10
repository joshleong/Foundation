# Creation, hosted

Creation's dev server (Vite, port 1420) in a machine, from Creation's committed tree. How hosting works is
`docs/hosted-apps.md`.

- **Out:** `recipes` (one row per flow template in `recipes/catalog.json`: id, name, description, version, how many
  parameters), `parameters` (one row per template parameter: template, parameter, type, default), `models` (one row
  per model in `src/model-catalog.json`: id, label, source, output, licence, note).
- **In:** `recipes` (name and description, by id) and `models` (label and note, by id). Ids, versions, parameters and
  graphs are never changed; a row whose id Creation doesn't have is left out.

Why these: Creation keeps its projects and Archive items in the browser (IndexedDB) or the desktop vault, not in its
repository, so a copy of its tree has no projects. The templates and the model catalogue are what it keeps on disk and
what its dev page loads (Templates in the flow workspace, Settings → Models), so a value written back shows there.

`sample/` is what `export.mjs` wrote from Creation at commit 96c10c3.
