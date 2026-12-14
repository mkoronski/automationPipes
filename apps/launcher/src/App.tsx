import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import { useEffect, useRef, useState } from 'react';
import {
  PIPES_LAYOUTS,
  addPipeline,
  createDefaultPipesCatalog,
  createPipeline,
  mountPipes,
  type PipesDocument,
  type PipesHandle,
  type PipesMotion,
  type PipesThemeMode,
} from 'automationpipes';
import { OPTION_SETS, SAMPLE } from './sample';

const catalog = createDefaultPipesCatalog();

interface Settings {
  theme: PipesThemeMode;
  layout: string;
  readonly: boolean;
  background: 'dots' | 'none';
  motion: PipesMotion;
  pipelineHeader: boolean;
  pan: boolean;
  zoom: boolean;
  flow: number;
  sibling: number;
  pipeline: number;
}

const INITIAL_SETTINGS: Settings = {
  theme: 'light',
  layout: PIPES_LAYOUTS[0]?.id ?? 'left-to-right',
  readonly: false,
  background: 'dots',
  motion: 'auto',
  pipelineHeader: true,
  pan: true,
  zoom: true,
  flow: 76,
  sibling: 28,
  pipeline: 44,
};

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<PipesHandle | null>(null);
  const [pipesDocument, setPipesDocument] = useState<PipesDocument | null>(SAMPLE);
  const [settings, setSettings] = useState<Settings>(INITIAL_SETTINGS);
  const [status, setStatus] = useState('No edits yet.');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const handle = mountPipes(host, {
      document: SAMPLE,
      theme: INITIAL_SETTINGS.theme,
      layout: INITIAL_SETTINGS.layout,
      readonly: INITIAL_SETTINGS.readonly,
      optionSets: OPTION_SETS,
      config: configFrom(INITIAL_SETTINGS),
      onDocumentChange: setPipesDocument,
      onChange: (event) => {
        const { document: _document, pipeline, ...rest } = event;
        const count = pipeline?.tiles.length ?? 0;
        setStatus(`${rest.type} · ${count} tile${count === 1 ? '' : 's'} in the affected pipeline`);
      },
    });
    handleRef.current = handle;
    return () => {
      handle.destroy();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => {
    handleRef.current?.setDocument(pipesDocument);
  }, [pipesDocument]);

  useEffect(() => {
    const handle = handleRef.current;
    if (!handle) return;
    handle.setTheme(settings.theme);
    handle.setLayout(settings.layout);
    handle.setReadonly(settings.readonly);
    handle.setConfig(configFrom(settings));
  }, [settings]);

  const empty = !pipesDocument?.pipelines.length;
  const patch = (partial: Partial<Settings>) => setSettings((current) => ({ ...current, ...partial }));

  return (
    <div className={settings.theme === 'dark' ? 'shell shell--dark' : 'shell'}>
      <aside className="panel">
        <header className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <div>
            <strong>Automation Pipes</strong>
            <p>Canvas editor for automation graphs.</p>
          </div>
        </header>

        <section>
          <h2>Document</h2>
          <div className="row">
            <button
              type="button"
              onClick={() => {
                setPipesDocument(SAMPLE);
                setStatus('Loaded the sample document.');
              }}
            >
              Sample
            </button>
            <button
              type="button"
              onClick={() => {
                setPipesDocument({ pipelines: [] });
                setStatus('Cleared the document.');
              }}
            >
              Clear
            </button>
          </div>
          <button
            type="button"
            className="wide primary"
            onClick={() => {
              setPipesDocument((current) => addPipeline(current, createPipeline(catalog)));
              setStatus('Added an automation.');
            }}
          >
            New automation
          </button>
        </section>

        <section>
          <h2>Appearance</h2>
          <label>
            Theme
            <select
              value={settings.theme}
              onChange={(event) => patch({ theme: event.target.value as PipesThemeMode })}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Background
            <select
              value={settings.background}
              onChange={(event) => patch({ background: event.target.value as Settings['background'] })}
            >
              <option value="dots">Dot grid</option>
              <option value="none">Plain</option>
            </select>
          </label>
          <label>
            Motion
            <select
              value={settings.motion}
              onChange={(event) => patch({ motion: event.target.value as PipesMotion })}
            >
              <option value="auto">Follow system</option>
              <option value="on">Always on</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.pipelineHeader}
              onChange={(event) => patch({ pipelineHeader: event.target.checked })}
            />
            Pipeline header
          </label>
        </section>

        <section>
          <h2>Layout</h2>
          <div className="layouts">
            {PIPES_LAYOUTS.map((layout) => (
              <button
                key={layout.id}
                type="button"
                className={settings.layout === layout.id ? 'is-active' : undefined}
                onClick={() => patch({ layout: layout.id })}
              >
                {layout.label}
              </button>
            ))}
          </div>
          <div className="spacing">
            <NumberField label="Flow" value={settings.flow} onChange={(flow) => patch({ flow })} />
            <NumberField label="Sibling" value={settings.sibling} onChange={(sibling) => patch({ sibling })} />
            <NumberField label="Pipeline" value={settings.pipeline} onChange={(pipeline) => patch({ pipeline })} />
          </div>
        </section>

        <section>
          <h2>Interaction</h2>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.readonly}
              onChange={(event) => patch({ readonly: event.target.checked })}
            />
            Read only
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.pan} onChange={(event) => patch({ pan: event.target.checked })} />
            Pan
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.zoom}
              onChange={(event) => patch({ zoom: event.target.checked })}
            />
            Zoom
          </label>
          <button type="button" className="wide" onClick={() => handleRef.current?.fitView()}>
            Fit view
          </button>
        </section>
      </aside>

      <div className="stage">
        <div ref={hostRef} className="canvas" />
        {empty ? <p className="empty">Nothing to draw. Load the sample or add an automation.</p> : null}
        <footer>{status}</footer>
      </div>
    </div>
  );
}

function configFrom(settings: Settings) {
  return {
    background: settings.background,
    motion: settings.motion,
    pipelineHeader: settings.pipelineHeader,
    interaction: { pan: settings.pan, zoom: settings.zoom },
    spacing: {
      flow: settings.flow,
      sibling: settings.sibling,
      pipeline: settings.pipeline,
    },
  };
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={8}
        max={240}
        value={value}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
      />
    </label>
  );
}
