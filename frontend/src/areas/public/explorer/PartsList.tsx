import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentInfo } from '../../../building/info.ts';
import { useLocale } from '../../../i18n/index.tsx';

interface Props { parts: ComponentInfo[]; levelName: (level: number) => string; selected: string | null; onSelect: (key: string | null) => void }
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every part of the building by level. Works with the keyboard and without 3D. */
export function PartsList({ parts, levelName, selected, onSelect }: Props) {
  const { t } = useLocale(), e = t.explorer, [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const levels = useMemo(() => {
    const q = plain(query.trim());
    const found = parts.filter((p) => !q || plain(`${e.categories[p.category].name} ${p.key} ${levelName(p.level)}`).includes(q));
    return [...Map.groupBy(found, (p) => p.level)].sort(([a], [b]) => b - a);
  }, [parts, query, e, levelName]);

  // Selecting in the model brings the matching line into view.
  useEffect(() => { list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); }, [selected]);

  return (
    <div className="flex min-h-0 flex-col">
      <label htmlFor="part-search" className="sr-only">{e.search}</label>
      <input id="part-search" type="search" className="input" placeholder={e.search} value={query} onChange={(ev) => setQuery(ev.target.value)} />
      <div ref={list} className="parts mt-3">
        {levels.length === 0 && <p className="py-3">{e.none}</p>}
        {levels.map(([level, items]) => (
          <section key={level}>
            <h3>{levelName(level)}</h3>
            <ul>{items.map((p) => (
              <li key={p.key}><button type="button" aria-pressed={selected === p.key} onClick={() => onSelect(selected === p.key ? null : p.key)}><span>{e.categories[p.category].name}</span><span className="tabular-nums">{p.key}</span></button></li>
            ))}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
