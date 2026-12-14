import { PIPE_OPTION_SETS, type PipeOptionSets, type PipesDocument } from 'automationpipes';

export const SAMPLE: PipesDocument = {
  pipelines: [
    {
      id: 'p_review',
      name: 'Review',
      enabled: true,
      tiles: [
        { id: 't1', kind: 'when', source: 'event', config: { event: 'created' }, labels: { event: 'Created' } },
        { id: 't2', kind: 'when', source: 'interval', config: { unit: 'hour', every: '2' } },
        {
          id: 't3',
          kind: 'then',
          source: 'note',
          config: { note: 'Write down what changed and who should look at it next.' },
        },
        { id: 't4', kind: 'then', source: 'output', config: { output: 'inbox' }, labels: { output: 'Inbox' } },
      ],
      connections: [
        { id: 'c1', from: 't1', to: 't2', flow: 'aggregate' },
        { id: 'c2', from: 't2', to: 't3' },
        { id: 'c3', from: 't3', to: 't4' },
      ],
    },
    {
      id: 'p_hourly',
      name: 'Hourly check',
      enabled: false,
      tiles: [
        { id: 'm1', kind: 'when', source: 'schedule', config: {} },
        { id: 'm2', kind: 'then', source: 'note', config: {} },
        { id: 'm3', kind: 'then', source: 'output', config: {} },
      ],
      connections: [
        { id: 'mc1', from: 'm1', to: 'm2' },
        { id: 'mc2', from: 'm2', to: 'm3' },
      ],
    },
    {
      id: 'p_branch',
      name: '',
      enabled: true,
      tiles: [
        { id: 'b1', kind: 'when', source: 'event', config: {} },
        { id: 'b2', kind: 'then', source: 'note', config: { note: 'Leave a short note.' } },
        { id: 'b3', kind: 'when', source: 'schedule', config: {} },
        { id: 'b4', kind: 'when', source: null, config: {} },
      ],
      connections: [
        { id: 'bc1', from: 'b1', to: 'b2' },
        { id: 'bc2', from: 'b1', to: 'b3' },
        { id: 'bc3', from: 'b3', to: 'b4' },
      ],
    },
  ],
};

export const OPTION_SETS: PipeOptionSets = {
  [PIPE_OPTION_SETS.events]: [
    { value: 'created', label: 'Created' },
    { value: 'updated', label: 'Updated' },
    { value: 'closed', label: 'Closed' },
  ],
  [PIPE_OPTION_SETS.outputs]: [
    { value: 'inbox', label: 'Inbox' },
    { value: 'archive', label: 'Archive' },
    { value: 'log', label: 'Log' },
  ],
};
