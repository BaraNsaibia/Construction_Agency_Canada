/** Texts of the 3D model, shared by the workspace and the client portal. */
export const en = {
  loading: 'Loading the model', failed: 'The model file could not be loaded. The list of parts still works.', retry: 'Try again', noWebgl: 'This browser cannot show 3D. The list of parts holds the same information.',
  title: '3D model', views: 'View', view: { overview: 'Overview', plan: 'Plan', front: 'Front', right: 'Right', back: 'Back', left: 'Left' }, frame: 'Zoom to selection',
  colour: 'Colour by', status: 'Status', materials: 'Materials', separate: 'Separate the levels',
  cut: 'Section', cuts: { none: 'None', level: 'Horizontal', across: 'Left to right', along: 'Front to back' }, cutAt: 'Position of the section',
  levels: 'Levels', whole: 'Whole house', only: 'Only this level', upTo: (name: string) => `Up to ${name.toLowerCase()}`, roof: 'Roof', level: (n: number) => (n < 0 ? 'Below ground' : n === 0 ? 'Ground' : `Level ${n}`),
  help: 'Drag to turn, scroll to zoom, drag with the right button to move.',
  helpTouch: 'Drag to turn, pinch to zoom, move it with two fingers.',
  state: { NOT_LINKED: 'Not scheduled', NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', DELAYED: 'Delayed', BLOCKED: 'Blocked', COMPLETED: 'Completed' },
  filter: 'Show only', filterText: 'Other parts fade.', all: 'Show all',
  parts: 'Parts', search: 'Search parts', none: 'No part has that name.', several: 'Select several', count: (n: number) => `${n} ${n === 1 ? 'part' : 'parts'}`, selectAll: (n: number) => (n === 1 ? 'Select it' : `Select all ${n}`), clear: 'Clear the selection',
  category: 'Kind', at: 'Level', key: 'Key in the model', done: 'Done', noTask: 'No task is linked to this part.', nothing: 'Select a part in the model or in the list.',
  sample: 'Demonstration model. It is not a real house.',
};
export type ModelText = typeof en;
