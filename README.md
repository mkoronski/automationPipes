# Automation Pipes

A canvas for drawing pipelines. The library is only the display: tiles, connections, camera, and the menus that edit them. What a tile means is a catalog the host passes in. The default catalog is a neutral stand-in (schedule, interval, event, note, output) so the canvas can be opened before that catalog exists.

The graph is drawn with [PixiJS](https://pixijs.com). Menus, the time picker, and the text dialog are plain DOM, so they stay sharp in any UI toolkit.

React is not a dependency of the library. The repository includes a React launcher that exposes the configuration surface: theme, layout, spacing, motion, and interaction.

## License

Copyright (C) 2026 mkoronski.

Licensed under the **GNU General Public License v3.0 only**. This is a copyleft license, not a permissive one.

You may use, study, modify, and distribute this program, including in commercial products. If you distribute a modified version, or a larger work that includes this program, you must license that work under GPL-3.0 as well and make the corresponding source available to the people who receive it. You may not relicense it under MIT, Apache, or a proprietary license, and you may not strip these terms.

See [LICENSE](LICENSE) for the full text.

## Install

The library peers on PixiJS 8. The host application supplies it.

```bash
npm install pixi.js automationpipes
```

This repository is private for now. Until it is published, depend on it from a checkout:

```json
{
  "dependencies": {
    "pixi.js": "^8.23.0",
    "automationpipes": "file:../automationpipes/packages/automationpipes"
  }
}
```

Build the package first with `npm run build:lib`.

## Use it from any UI

Give the host element a width and a height. `mountPipes` fills that box.

```ts
import { mountPipes } from 'automationpipes';
import 'pixi.js';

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
    console.log(event.type, event.pipelineId);
  },
});

editor.setTheme('light');
editor.fitView();
editor.destroy();
```

The same call works inside React, Vue, Angular, Svelte, or a static page. In React, mount it from `useEffect` and tear it down in the cleanup. The launcher in `apps/launcher` is that pattern, with a settings panel beside the canvas.

`onDocumentChange` receives the whole next document. `onChange` names the edit (`tile-added`, `tile-updated`, `tile-removed`, `connection-updated`, `pipeline-updated`, `pipeline-removed`) so a host can persist just the affected pipeline.

An empty document draws nothing.

## Configuration

`config` is a partial of the defaults from `createDefaultPipesConfig()`. Nested objects merge key by key. `catalog` and `layouts` replace the whole value.

| Field | What it changes |
| --- | --- |
| `catalog` | Kinds, sources, fields, and flow modes. This is the whole vocabulary of the tiles; replace it for a real product |
| `scopeOptions` | Optional wraps on a `then` tile. Empty by default |
| `palettes.light` / `palettes.dark` | Colours, as CSS colour strings |
| `layouts` | Layout implementations offered to `setLayout` |
| `spacing` | `flow`, `sibling`, and `pipeline` gaps |
| `labels` | Every string the editor draws on its own |
| `interaction` | Pan, zoom, and zoom limits |
| `viewInsets` | Screen pixels the host covers with its own chrome |
| `motion` | `auto` (honours reduced motion), `on`, or `off` |
| `background` | `dots` or `none` |
| `pipelineHeader` | Name, enable switch, and delete on each pipeline |
| `fontFamily` | Canvas typeface. `null` uses the host element's font |
| `idFactory` | Ids for tiles and connections the editor creates |

Built-in layouts are `left-to-right`, `center-out`, and `top-to-bottom`.

The document model (`PipesDocument`, `createPipeline`, `addPipeline`, `validatePipes`, and the other pure edits) is exported next to `mountPipes`, so a host can change a pipeline without going through the canvas.

## Scripts

From the repository root, with Node 20 or newer:

```bash
npm install
npm run dev          # React launcher at http://localhost:5173
npm run build        # library (ESM + .d.ts) and launcher
npm run build:lib    # packages/automationpipes/dist only
npm run preview      # production launcher
```

The library build is Vite in library mode: one ESM entry, PixiJS left external, declarations rolled into `dist/index.d.ts`. That is the same shape a modern React component package publishes. The launcher is a separate Vite + React application and is not part of the published entry.

## Layout of the repo

```
packages/automationpipes   the library
apps/launcher              React configuration shell
```
