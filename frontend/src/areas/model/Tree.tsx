import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar, useModelText, type Names } from './Panels.tsx';
import type { ModelPart } from './pieces.ts';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const LIMIT = 300;

/** Every part by storey and kind. It works with the keyboard and without 3D, and holds the same information. */
export function Tree({ parts, names, selected, onSelect, several }: { parts: ModelPart[]; names: Names; selected: ReadonlySet<string>; onSelect: (keys: string[], more: boolean) => void; several: boolean }) {
  const t = useModelText(), [query, setQuery] = useState(''), [open, setOpen] = useState<ReadonlySet<string>>(new Set()), list = useRef<HTMLDivElement>(null);
  const q = plain(query.trim());
  const tree = useMemo(() => {
    const found = parts.filter((p) => !q || plain(`${names.kind(p.category)} ${p.name} ${p.key} ${names.level(p.level)}`).includes(q));
    return [...Map.groupBy(found, (p) => p.level)].sort(([a], [b]) => b - a).map(([level, items]) => ({ level, items, kinds: [...Map.groupBy(items, (p) => p.category)].sort(([a], [b]) => names.kind(a).localeCompare(names.kind(b))) }));
  }, [parts, q, names]);
  const toggle = (key: string, on: boolean) => setOpen((old) => { if (old.has(key) === on) return old; const next = new Set(old); if (on) next.add(key); else next.delete(key); return next; });

  // Selecting in the model opens the branch that holds the part. Once it is open, its line comes into view.
  const last = [...selected].at(-1), sought = useRef<string>(null);
  useEffect(() => {
    const part = parts.find((p) => p.key === last);
    sought.current = part ? part.key : null;
    if (part) setOpen((old) => (old.has(`${part.level}`) && old.has(`${part.level}/${part.category}`) ? old : new Set([...old, `${part.level}`, `${part.level}/${part.category}`])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last]);
  useEffect(() => {
    const box = list.current, line = sought.current && box?.querySelector(`[data-key="${CSS.escape(sought.current)}"]`);
    if (!box || !line) return;
    sought.current = null;
    // Only the list moves, never the page.
    const a = line.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  });

  return (
    <div className="tree">
      <label><span className="sr-only">{t.search}</span><input type="search" className="input" placeholder={t.search} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      <div ref={list} className="tree-list">
        {tree.length === 0 && <p className="quiet py-2">{t.none}</p>}
        {tree.map(({ level, items, kinds }) => (
          <details key={level} open={!!q || open.has(`${level}`)} onToggle={(e) => { if (!q) toggle(`${level}`, e.currentTarget.open); }}>
            <summary><span>{names.level(level)}</span><StatusBar parts={items} /><span className="quiet">{items.length}</span></summary>
            {(q || open.has(`${level}`)) && kinds.map(([kind, members]) => {
              const id = `${level}/${kind}`, shown = q ? items.length <= 60 || open.has(id) : open.has(id);
              return (
                <details key={kind} open={shown} onToggle={(e) => toggle(id, e.currentTarget.open)}>
                  <summary><span>{names.kind(kind)}</span><StatusBar parts={members} /><span className="quiet">{members.length}</span></summary>
                  {shown && (
                    <ul>
                      {members.length > 1 && several && <li><button type="button" className="text-link small" onClick={() => onSelect(members.map((p) => p.key), true)}>{t.selectAll(members.length)}</button></li>}
                      {members.slice(0, LIMIT).map((p) => <li key={p.key}><button type="button" data-key={p.key} aria-pressed={selected.has(p.key)} onClick={(e) => onSelect([p.key], several || e.ctrlKey || e.metaKey)}><i data-state={p.status} aria-hidden="true" /><span>{p.name}</span><span className="quiet small">{t.state[p.status]}</span></button></li>)}
                      {members.length > LIMIT && <li className="quiet small">{t.search}: {t.count(members.length)}</li>}
                    </ul>
                  )}
                </details>
              );
            })}
          </details>
        ))}
      </div>
    </div>
  );
}
