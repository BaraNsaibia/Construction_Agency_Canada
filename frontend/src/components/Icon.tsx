/** Small drawings in one line weight, for the bar at the foot of a phone and the first steps in the account. Always beside a word. */
const LINES = {
  home: 'M3 9.5 10 4l7 5.5M5 8.3V16h10V8.3M8.4 16v-4.4h3.2V16',
  project: 'M3 16.5h14M4.5 16.5v-4h11v4M6 12.5v-4h8v4M7.5 8.5v-4h5v4',
  message: 'M3 5h14v9H9l-3.5 3v-3H3zM6.5 8.3h7M6.5 10.9h4.6',
  visit: 'M3.5 5h13v11.5h-13zM3.5 8.5h13M7 3v3.4M13 3v3.4M7 12.4l2.1 2 3.9-3.6',
  request: 'M5 3h7l3 3v11H5zM12 3v3h3M7.5 9.5h5M7.5 12.5h5',
  report: 'M10 3.5 17.5 16.5h-15zM10 8.2v4.2M10 14.4v.3',
  task: 'M3.5 5.5 5 7l2.5-3M9.5 6h7M3.5 11.5 5 13l2.5-3M9.5 12h7M9.5 16.5h7',
  search: 'M8.8 3.5a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6zM12.7 12.7 17 17',
  menu: 'M3 5.5h14M3 10h14M3 14.5h14',
} as const;
export type IconName = keyof typeof LINES;

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="round" className="shrink-0"><path d={LINES[name]} /></svg>
);
