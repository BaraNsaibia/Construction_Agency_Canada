import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { addMonths, companyDay, monthDays } from './formats.ts';
import { usePortal } from './use-portal.ts';

/** A month with the days that still have free times, and the times of the chosen day. Always in company time. */
export function Calendar({ type, moving, chosen, onChoose }: { type: string; moving?: string; chosen: string; onChoose: (start: string) => void }) {
  const { t, f, lang } = usePortal(), texts = useAccountText(), a = t.appointment, now = companyDay(new Date()).slice(0, 7);
  const [month, setMonth] = useState(now), [day, setDay] = useState('');
  const days = monthDays(month), query = new URLSearchParams({ type, from: days[0], to: days.at(-1)!, ...(moving ? { moving } : {}) });
  // The key starts like every other, so live updates refresh the free times too.
  const free = useQuery({ queryKey: ['/portal/availability', query.toString()], queryFn: () => api<Schemas['Availability']>('GET', `/portal/availability?${query}`), staleTime: 0, placeholderData: keepPreviousData });
  const byDay = useMemo(() => Map.groupBy(free.data?.starts ?? [], companyDay), [free.data]);
  const weekdays = days.slice(0, 7).map((d) => new Intl.DateTimeFormat(`${lang}-CA`, { weekday: 'short', timeZone: 'UTC' }).format(new Date(d)));
  const move = (n: number) => { setMonth(addMonths(month, n)); setDay(''); onChoose(''); };
  const inMonth = days.filter((d) => d.startsWith(month)), any = inMonth.some((d) => byDay.has(d)), times = byDay.get(day) ?? [];
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <div className="calendar">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <button type="button" className="button line" disabled={month <= now} aria-label={a.previous} onClick={() => move(-1)}><Arrow back /></button>
          <p className="text-xl font-semibold first-letter:uppercase" aria-live="polite">{f.month(`${month}-01`)}</p>
          <button type="button" className="button line" disabled={month >= addMonths(now, 3)} aria-label={a.following} onClick={() => move(1)}><Arrow /></button>
        </div>
        <table aria-busy={free.isFetching}>
          <thead><tr>{weekdays.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((d) => {
                  const count = byDay.get(d)?.length ?? 0;
                  return <td key={d}>{d.startsWith(month) && <button type="button" disabled={!count} aria-pressed={d === day} aria-label={`${f.fullDay(d)}, ${count ? a.free(count) : a.full}`} onClick={() => { setDay(d); onChoose(''); }}>{Number(d.slice(8))}</button>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-base">{a.zone}</p>
      </div>
      <div aria-live="polite">
        {free.isError ? <p className="form-message" data-bad>{errorText(texts, free.error)}</p>
          : free.isPending ? <p>{a.loading}…</p>
            : !any ? <p>{a.noneInMonth}</p>
              : !times.length ? <p>{a.pickDay}</p>
                : <><p className="mb-3 font-semibold" id="free-times">{a.times(f.fullDay(day))}</p><div className="choices" role="group" aria-labelledby="free-times">{times.map((s) => <button key={s} type="button" aria-pressed={s === chosen} onClick={() => onChoose(s)}>{f.time(s)}</button>)}</div></>}
      </div>
    </div>
  );
}

const Arrow = ({ back }: { back?: boolean }) => <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" className={back ? 'rotate-180' : ''}><path d="M3 9h12M10 4l5 5-5 5" /></svg>;
