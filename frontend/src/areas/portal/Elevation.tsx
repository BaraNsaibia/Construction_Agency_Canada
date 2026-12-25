import { useId } from 'react';
import type { Schemas } from '../../api/client.ts';
import { usePortal } from './use-portal.ts';

/** Measurements of the drawing. A floor is ten boards high, and so is the roof. */
const BOARDS = 10, BOARD = 6.4, COURSE = 11.5, EAVES = 20, LEFT = 204, WIDTH = 344, TOTAL = 714, TOP = 26, EARTH = 30;

export function useLevelName(top: number) {
  const p = usePortal().t.project;
  return (level: number) => (level < 0 ? p.foundation : level === 0 ? p.ground : level === top ? p.roof : p.level(level));
}

/** What a floor has besides boards: windows, and the front door on the ground floor. Sizes are shares of the floor. */
const OPENINGS = { ground: [[0.08, 0.24, 0.22, 0.5], [0.42, 0.2, 0.13, 0.8], [0.68, 0.24, 0.24, 0.5]], upper: [[0.12, 0.2, 0.15, 0.56], [0.425, 0.2, 0.15, 0.56], [0.73, 0.2, 0.15, 0.56]] };

/** The client's house, seen straight on. Every floor is ten boards high, and each blue one is a tenth of its work. */
export function Elevation({ levels, small }: { levels: Schemas['ClientLevel'][]; small?: boolean }) {
  const { t, f } = usePortal(), top = Math.max(...levels.map((l) => l.level)), name = useLevelName(top), id = useId();
  const rows = [...levels].sort((a, b) => b.level - a.level);
  let next = TOP;
  const drawn = rows.map((l) => {
    const roof = l.level === top && top > 0, deep = l.level < 0, height = roof ? BOARDS * COURSE : deep ? EARTH : BOARDS * BOARD, y = next;
    next += height;
    return { ...l, roof, deep, height, y };
  });
  const ground = drawn.find((l) => l.deep)?.y ?? next, middle = LEFT + WIDTH / 2;
  return (
    <figure>
      <svg viewBox={`0 0 ${TOTAL} ${next + 14}`} className="elevation" role="img" aria-label={rows.map((l) => `${name(l.level)}: ${f.percent(l.completion_pct)}`).join('. ')}>
        {drawn.map((l, i) => {
          const done = Number(l.completion_pct) / 10, step = l.deep ? l.height : l.height / BOARDS, base = l.y + l.height, words = l.roof ? base - 34 : l.y + l.height / 2 + 6;
          const shape = l.roof ? `M${LEFT - EAVES} ${base}L${middle} ${l.y}L${LEFT + WIDTH + EAVES} ${base}Z` : `M${LEFT} ${l.y}h${WIDTH}v${l.height}h${-WIDTH}Z`, clip = `${id}${i}`;
          return (
            <g key={l.level} aria-hidden="true">
              <text x={0} y={words} className="lvl">{name(l.level)}</text>
              <text x={TOTAL} y={words} textAnchor="end" className="pct">{f.percent(l.completion_pct)}</text>
              <clipPath id={clip}><path d={shape} /></clipPath>
              <path d={shape} className={l.deep ? 'earth' : 'wall'} />
              <g clipPath={`url(#${clip})`}>
                {/* The foundation fills from left to right, everything above it from the bottom up. */}
                {l.deep ? <rect x={LEFT} y={l.y} width={(WIDTH * Math.min(10, done)) / 10} height={l.height} className="built" />
                  : Array.from({ length: BOARDS }, (_, b) => { const share = Math.min(1, Math.max(0, done - b)); return share > 0 && <rect key={b} x={LEFT - EAVES} y={base - (b + share) * step} width={WIDTH + EAVES * 2} height={step * share} className="built" style={{ '--i': i * 0.4 + b } as React.CSSProperties} />; })}
                {!l.deep && Array.from({ length: BOARDS - 1 }, (_, b) => <line key={b} x1={LEFT - EAVES} x2={LEFT + WIDTH + EAVES} y1={base - (b + 1) * step} y2={base - (b + 1) * step} className="board" />)}
              </g>
              {!l.roof && !l.deep && OPENINGS[l.level === 0 ? 'ground' : 'upper'].map(([x, y, w, h]) => <g key={x}><rect x={LEFT + x * WIDTH} y={l.y + y * l.height} width={w * WIDTH} height={h * l.height} className="bay" />{h < 0.8 && <line x1={LEFT + (x + w / 2) * WIDTH} x2={LEFT + (x + w / 2) * WIDTH} y1={l.y + y * l.height} y2={l.y + (y + h) * l.height} className="bar" />}</g>)}
              {l.roof && <circle cx={middle} cy={base - 42} r={13} className="bay" />}
              <path d={shape} className="edge" />
            </g>
          );
        })}
        <line x1={LEFT - 44} x2={LEFT + WIDTH + 44} y1={ground} y2={ground} className="ground" />
      </svg>
      {!small && <figcaption className="mt-4 max-w-[60ch] text-base">{t.project.levelsText}</figcaption>}
    </figure>
  );
}
