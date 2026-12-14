# Automation Pipes

A canvas for drawing pipelines. The library only displays and edits a document: tiles, connections, the camera, and the menus on top of the canvas. What a tile means is a catalog the host passes in. The default catalog is a neutral stand-in (schedule, interval, event, note, output) so the canvas can be opened before a real catalog exists.

The graph is drawn with [PixiJS](https://pixijs.com). Menus, the time picker, and the text dialog are plain DOM, so they stay sharp in any UI toolkit. React is not a dependency of the library. The repository includes a React launcher that exposes the configuration surface.

## Screenshots

The pictures below are the included launcher, loaded with the sample document.

**Left to right, light theme.** Configured tiles are green. A tile that is missing a source or a required field is red. The node between two *when* tiles is the flow control for that connection.

![Left-to-right layout in the light theme](docs/images/light-left-to-right.png)

**Top to bottom, dark theme.** The same document, with the layout and palette switched from the side panel. Drag the background to pan. Pinch or hold Ctrl/⌘ and scroll to zoom, then use Fit view to frame every pipeline again.

![Top-to-bottom layout in the dark theme](docs/images/dark-top-to-bottom.png)

A third built-in layout, **From the center**, places each pipeline on a ring around its root. Spacing between tiles (`flow`), siblings, and pipelines is editable from the same panel.

## What the canvas shows

| Piece | Role |
| --- | --- |
| Pipeline | A named graph with an on/off switch. The header is optional. |
| Tile | One step. It has a kind (`when` or `then` in the default catalog), a source, and the fields that source defines. |
| Connection | A directed edge. When the catalog says the edge carries flow control, a node sits on the line and opens a small menu. |
| `+` | Adds the next tile after the one you clicked. |
| Empty field | Drawn as a placeholder. A required empty field keeps the tile red. |
| Empty document | Draws nothing. The host decides what to show instead. |

Colour follows validation. A tile is valid when its kind and source are known and every required field has a value. A `then` tile in the default catalog also requires a `when` somewhere upstream. `validatePipes` returns the same result the canvas is painting, so a host can show it elsewhere.

## Run the launcher

Node 20 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The side panel is not part of the library. It drives `mountPipes`:

- **Sample / Clear / New automation** replace the document.
- **Theme** is `light` or `dark`.
- **Background** is a dot grid or a plain canvas.
- **Motion** follows the operating system, or is forced on or off.
- **Layout** is `left-to-right`, `center-out`, or `top-to-bottom`.
- **Flow, sibling, pipeline** are the gaps the layout keeps, in world pixels.
- **Read only** draws the document with no menus, no `+`, and no rename.
- **Pan / Zoom** turn those gestures off without leaving read-only mode.
- **Fit view** frames every pipeline inside the host, clear of `viewInsets`.

The status line under the canvas is the last edit: `tile-added`, `tile-updated`, `tile-removed`, `connection-updated`, `pipeline-updated`, or `pipeline-removed`.

## Install the library

PixiJS 8 is a peer dependency. The host application supplies it.

```bash
npm install pixi.js automationpipes
```

This repository is private for now. Until the package is published, depend on a checkout and build it first with `npm run build:lib`:

```json
{
  "dependencies": {
    "pixi.js": "^8.23.0",
    "automationpipes": "file:../automationpipes/packages/automationpipes"
  }
}
```

## Mount it

Give the host element a real width and height. The canvas fills that box. The same call works from React, Vue, Angular, Svelte, or a page with no framework. In React, call it from `useEffect` and `destroy()` in the cleanup. The launcher is that pattern.

```ts
import { mountPipes } from 'automationpipes';

const editor = mountPipes(document.querySelector('#pipes')!, {
  document: { pipelines: [] },
  theme: 'dark',
  layout: 'left-to-right',
  optionSets: {},
  config: {
    background: 'dots',
    motion: 'auto',
    pipelineHeader: true,
    interaction: { pan: true, zoom: true },
  },
  onDocumentChange(document) {
    save(document);
  },
  onChange(event) {
    // event.type, event.pipelineId, event.document, event.pipeline
  },
});

editor.setTheme('light');
editor.setLayout('top-to-bottom');
editor.fitView();
editor.destroy();
```

The editor is controlled. It paints the document you pass and reports every edit. The canvas applies the edit locally at once, then `onDocumentChange` receives the whole next document and `onChange` names the part that moved. Passing that same document back into `setDocument` does not restart the canvas.

`setConfig` replaces the partial configuration layer. Nested objects merge onto the defaults. `catalog`, `layouts`, and `scopeOptions` replace the whole value.

## Document

A document is plain JSON.

```ts
const document = {
  pipelines: [
    {
      id: 'p1',
      name: 'Review',
      enabled: true,
      tiles: [
        { id: 't1', kind: 'when', source: 'event', config: { event: 'created' }, labels: { event: 'Created' } },
        { id: 't2', kind: 'then', source: 'note', config: { note: 'Write down what changed.' } },
      ],
      connections: [{ id: 'c1', from: 't1', to: 't2' }],
    },
  ],
};
```

`labels` is optional. It remembers the text of a select value so the tile still reads correctly when the option list is not loaded yet. `config` holds the field values keyed by the field's `key`.

Pure helpers are exported next to `mountPipes`: `createPipeline`, `addPipeline`, `addTileAfter`, `removeTile`, `setTileField`, `setConnectionFlow`, `validatePipes`, and the rest of the model. They return a new document and leave the input alone.

## Catalog

The catalog is the vocabulary. Kinds list the sources a tile of that kind may take. Each source lists its fields:

| Field type | Editor |
| --- | --- |
| `select` | Menu. Options are fixed on the field, or loaded at runtime through `optionSets[field.optionSet]`. |
| `time` | Hour and minute grid. The value is `HH:mm`. |
| `text` | Dialog. Enter inserts a line break. Ctrl/⌘+Enter saves. |
| `info` | Static line. It stores nothing. |

`flowModes` is the menu on a flow node. By default a flow node is drawn only between two tiles of the default kind (two `when` tiles). Set `hasFlowNode` to change that.

`createDefaultPipesCatalog()` is the stand-in used when a host does not pass a catalog. Replace it for a real product. Do not extend it in place if the tiles should mean something else. Pass a new catalog through `config.catalog`.

Option lists that change while the app runs (channels, people, records) stay out of the catalog. Pass them as `optionSets` so the catalog itself does not have to be rebuilt.

## Configuration

`config` is a partial of `createDefaultPipesConfig()`.

| Field | What it changes |
| --- | --- |
| `catalog` | Kinds, sources, fields, and flow modes |
| `scopeOptions` | Optional wraps drawn around a `then` tile. Empty by default, so no gear is shown |
| `palettes.light` / `palettes.dark` | Colours, as CSS colour strings |
| `layouts` | Layout implementations offered to `setLayout` |
| `spacing.flow` | Gap from a tile to the tiles it leads to |
| `spacing.sibling` | Gap between neighbouring tiles |
| `spacing.pipeline` | Gap between pipelines |
| `labels` | Every string the editor draws on its own |
| `interaction` | Pan, zoom, and the zoom limits (`minZoom`, `maxZoom`) |
| `viewInsets` | Screen pixels the host covers with its own chrome. Fit and reveal stay clear of them |
| `motion` | `auto` honours reduced motion, `on` and `off` force it |
| `background` | `dots` or `none` |
| `pipelineHeader` | Name, enable switch, and delete on each pipeline |
| `fontFamily` | Canvas typeface. `null` uses the font of the host element |
| `idFactory` | Ids for tiles and connections the editor creates |

Built-in layout ids are `left-to-right`, `center-out`, and `top-to-bottom`. A custom layout is an object `{ id, label, compute }` added through `config.layouts`. `compute` receives measured boxes and returns a placement per tile. Tiles must not overlap.

## Scripts

```bash
npm run dev          # launcher at http://localhost:5173
npm run build        # library (ESM + .d.ts) and the launcher
npm run build:lib    # packages/automationpipes/dist only
npm run preview      # production build of the launcher
```

The library build is Vite in library mode: one ESM entry, PixiJS left external, declarations rolled into `dist/index.d.ts`. The launcher is a separate Vite + React application and is not part of the published entry.

```
packages/automationpipes   the library
apps/launcher              React configuration shell
docs/images                screenshots used above
```

## License

Copyright (C) 2026 mkoronski.

Licensed under the **GNU General Public License v3.0 only**. This is a copyleft license, not a permissive one.

You may use, study, modify, and distribute this program, including in commercial products. If you distribute a modified version, or a larger work that includes this program, you must license that work under GPL-3.0 as well and make the corresponding source available to the people who receive it. You may not relicense it under MIT, Apache, or a proprietary license, and you may not strip these terms.

See [LICENSE](LICENSE) for the full text.
