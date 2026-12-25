import { useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useForm } from '../account/use-form.ts';
import { addDays, companyDay, companyMidnight } from '../portal/formats.ts';
import { Form } from '../portal/form.tsx';
import { FormButton, PEOPLE, ofEmployee } from './fields.tsx';
import { Ask, Head, Panel, Part } from './kit.tsx';
import { useAct, useGet, useOffice } from './use-office.ts';

type Set = Schemas['WorkingHours'];
interface Row { key: number; weekday: number; starts: string; ends: string }

function useWeekdays() {
  const name = new Intl.DateTimeFormat(`${useOffice().lang}-CA`, { weekday: 'long', timeZone: 'UTC' });
  // 5 January 2026 was a Monday.
  return Array.from({ length: 7 }, (_, i) => ({ number: i + 1, name: name.format(new Date(Date.UTC(2026, 0, 5 + i))) }));
}

function Edit({ set, onDone }: { set: Set; onDone: () => void }) {
  const { t } = useOffice(), s = t.setup, days = useWeekdays(), act = useAct(), form = useForm({}), [next, setNext] = useState(set.hours.length);
  const [rows, setRows] = useState<Row[]>(() => set.hours.map((h, key) => ({ key, weekday: h.weekday, starts: h.starts.slice(0, 5), ends: h.ends.slice(0, 5) })));
  const put = (key: number, to: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...to } : x)));
  const send = (hours: Omit<Row, 'key'>[]) => api('PUT', '/working-hours', { employee_id: set.employee_id, hours });
  return (
    <Form state={form} submit={t.common.save} onSubmit={() => {
      if (rows.some((r) => !r.starts || !r.ends || r.ends <= r.starts)) return form.refuse({}, t.fields.before_start);
      void form.run(async () => { await send(rows.map(({ weekday, starts, ends }) => ({ weekday, starts, ends }))); await act(() => Promise.resolve()); onDone(); });
    }} extra={set.employee_id !== null && <button type="button" className="text-link" onClick={async () => { if (await act(() => send([]))) onDone(); }}>{s.useCompany}</button>}>
      {days.map((d) => (
        <fieldset key={d.number} className="grid gap-2 border-t border-(--soft) pt-3">
          <legend className="contents"><span className="font-semibold first-letter:uppercase">{d.name}</span></legend>
          {rows.filter((r) => r.weekday === d.number).map((r) => (
            <div key={r.key} className="flex items-center gap-3">
              <label className="flex items-center gap-2">{s.starts}<input type="time" className="input" value={r.starts} onChange={(e) => put(r.key, { starts: e.target.value })} /></label>
              <label className="flex items-center gap-2">{s.ends}<input type="time" className="input" value={r.ends} onChange={(e) => put(r.key, { ends: e.target.value })} /></label>
              <button type="button" className="text-link" aria-label={`${t.common.remove}: ${d.name} ${r.starts}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>{t.common.remove}</button>
            </div>
          ))}
          <p><button type="button" className="text-link" aria-label={`${s.addHours}: ${d.name}`} onClick={() => { setRows((all) => [...all, { key: next, weekday: d.number, starts: '09:00', ends: '17:00' }]); setNext(next + 1); }}>{s.addHours}</button></p>
        </fieldset>
      ))}
    </Form>
  );
}

export function HoursPage() {
  const { t, f } = useOffice(), s = t.setup, days = useWeekdays(), hours = useGet<Set[]>('/working-hours'), closures = useGet<Schemas['Closure'][]>('/closures'), [editing, setEditing] = useState<Set | null>(null), [clashes, setClashes] = useState<string[]>([]);
  const name = (x: Set) => x.employee_name ?? s.companyHours, last = (c: Schemas['Closure']) => new Date(Date.parse(c.end) - 1).toISOString();
  return (
    <>
      <Head title={s.hours} intro={s.hoursText} />
      <Loaded query={hours}>{(sets) => (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={s.hours}>
          <table className="grid-table">
            <thead><tr><th scope="col">{s.who}</th>{days.map((d) => <th key={d.number} scope="col" className="first-letter:uppercase">{d.name}</th>)}<th scope="col" className="end">{t.common.actions}</th></tr></thead>
            <tbody>{sets.map((x) => (
              <tr key={x.employee_id ?? 0}><td><b className="font-semibold">{name(x)}</b></td>
                {x.employee_id !== null && !x.hours.length ? <td colSpan={7} className="quiet">{s.follows}</td> : days.map((d) => { const open = x.hours.filter((h) => h.weekday === d.number); return <td key={d.number} className="nowrap">{open.length ? open.map((h) => <span key={h.starts} className="block">{h.starts.slice(0, 5)}–{h.ends.slice(0, 5)}</span>) : <span className="quiet">{s.closed}</span>}</td>; })}
                <td className="end"><button type="button" className="text-link" aria-label={`${t.common.edit}: ${name(x)}`} onClick={() => setEditing(x)}>{t.common.edit}</button></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}</Loaded>
      <p className="quiet small mt-3">{s.findPeople}</p>
      <div className="mt-8"><Part title={s.closures} action={
        <FormButton className="button" spec={() => ({
          title: s.addClosure, submit: t.common.add,
          fields: [{ kind: 'lookup', name: 'employee_id', label: s.who, hint: s.everyone, path: PEOPLE, map: ofEmployee, optional: true }, { kind: 'date', name: 'start', label: s.firstDay, value: companyDay(new Date()) }, { kind: 'date', name: 'end', label: s.lastDay, value: companyDay(new Date()) }, { kind: 'text', name: 'reason', label: s.reason, max: 200 }],
          // The last day counts in full, so the period ends when the next day begins.
          send: async (v) => { const made = await api<Schemas['NewClosure']>('POST', '/closures', { employee_id: v.employee_id ? Number(v.employee_id) : null, start: companyMidnight(String(v.start)), end: companyMidnight(addDays(String(v.end), 1)), reason: v.reason }); setClashes(made.clashes); },
        })}>{s.addClosure}</FormButton>}>
        {clashes.length > 0 && <p className="form-message mb-4" role="status">{s.clashes(clashes.join(', '))}</p>}
        <Loaded query={closures}>{(rows) => (rows.length ? <ul className="lines">{rows.map((c) => <li key={c.id}><div><p className="font-semibold">{f.brief(c.start)}{companyDay(c.start) !== companyDay(last(c)) && ` – ${f.brief(last(c))}`}</p><p className="quiet small">{c.employee_name ?? s.everyone}, {c.reason}</p></div><Ask className="text-link" title={t.common.delete} text={c.reason} confirm={t.common.delete} step={() => api('DELETE', `/closures/${c.id}`)}>{t.common.delete}</Ask></li>)}</ul> : <p className="quiet">{s.noClosures}</p>)}</Loaded>
      </Part></div>
      <Panel title={editing ? s.editHours(name(editing)) : ''} open={editing !== null} onClose={() => setEditing(null)}>{editing && <Edit set={editing} onDone={() => setEditing(null)} />}</Panel>
    </>
  );
}
