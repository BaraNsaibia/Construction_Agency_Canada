import { useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useForm, type Values } from '../account/use-form.ts';
import { addDays, companyDay, companyMinutes, mondayOf } from '../portal/formats.ts';
import { Area, Choice, Form, Text } from '../portal/form.tsx';
import { FormButton, Lookup, ofClient, ofProject, type Found as Option } from './fields.tsx';
import { Facts, Found, Head, Mark, Panel, Part, Sample, State } from './kit.tsx';
import { Filters, List, useFilters, type Column, type Filter } from './List.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

type Row = Schemas['StaffReservation'];
type Detail = Schemas['StaffReservationDetail'];

/** Free times of the next seven days, by person. They come from the server, which checks them again when the time is booked. */
function FreeTimes({ type, day, clientId, moving, chosen, onChoose }: { type: string; day: string; clientId?: string; moving?: string; chosen: string; onChoose: (value: string) => void }) {
  const { t, f } = useOffice(), a = t.appointment, query = new URLSearchParams({ type, from: day, to: addDays(day, 6), ...(clientId ? { client_id: clientId } : {}), ...(moving ? { moving } : {}) });
  const free = useGet<Schemas['StaffAvailability']>(type && day ? `/availability?${query}` : null);
  if (!type) return <p className="quiet">{a.chooseClient}</p>;
  return (
    <Loaded query={free}>{(all) => {
      const hosts = all.hosts.filter((h) => h.starts.length);
      if (!hosts.length) return <p>{a.noFree}</p>;
      return (
        <div className="grid max-h-80 gap-4 overflow-y-auto" tabIndex={0} role="region" aria-label={a.free}>
          {hosts.map((h) => {
            const days = [...new Set(h.starts.map(companyDay))];
            return (
              <div key={h.host_id}>
                <h3 className="mb-1">{h.host_name}</h3>
                {days.map((d) => <div key={d} className="mb-2"><p className="small quiet mb-1 first-letter:uppercase">{f.fullDay(d)}</p><div className="choices">{h.starts.filter((s) => companyDay(s) === d).map((s) => { const value = `${s}|${h.host_id}`; return <button key={value} type="button" aria-pressed={chosen === value} onClick={() => onChoose(value)}>{f.time(s)}</button>; })}</div></div>)}
              </div>
            );
          })}
        </div>
      );
    }}</Loaded>
  );
}

export function Book({ onDone }: { onDone: (reference: string) => void }) {
  const { t, f, own } = useOffice(), a = t.appointment, types = (useGet<Schemas['AppointmentTypeRow'][]>('/appointment-types').data ?? []).filter((x) => x.is_active), queries = useQueryClient();
  const form = useForm<Values>({ type: '', day: companyDay(new Date()), location: '', message: '', time: '' }), [client, setClient] = useState<Option | null>(null), [project, setProject] = useState<Option | null>(null), v = form.values;
  const submit = () => {
    const missing = form.missing('type', 'time');
    if (!client) missing.client = t.fields.unknown;
    if (Object.keys(missing).length) return form.refuse(missing);
    const [start, host] = v.time.split('|');
    void form.run(async () => {
      const made = await api<Schemas['Receipt']>('POST', '/reservations', { client_id: Number(client!.value), type: v.type, start, host_id: Number(host), project: project?.value ?? null, location: v.location.trim() || null, message: v.message.trim() || null });
      await queries.invalidateQueries();
      onDone(made.reference);
    }, () => { void queries.invalidateQueries(); });
  };
  return (
    <Form state={form} onSubmit={submit} submit={a.bookSubmit}>
      <Lookup label={a.client} path="/clients?is_active=true" map={ofClient} chosen={client} onChoose={(c) => { setClient(c); form.set('time', ''); }} problem={client ? undefined : form.problems.client} />
      <Choice {...form.bind('type')} onValue={(x) => form.setValues({ ...v, type: x, time: '' })} label={a.kind} empty={t.common.choose} options={types.map((x) => [x.code, `${own(x)}, ${x.duration_minutes} min`])} />
      <Text {...form.bind('day')} onValue={(x) => form.setValues({ ...v, day: x, time: '' })} type="date" min={companyDay(new Date())} label={a.day} />
      <div><p className="mb-1.5 font-semibold">{a.free}</p><FreeTimes type={client ? v.type : ''} day={v.day} clientId={client?.value} chosen={v.time} onChoose={(x) => form.set('time', x)} />{form.problems.time && <p className="field-problem">{form.problems.time}</p>}{v.time && <p className="mt-2 font-semibold" role="status">{a.chosen}: {f.moment(v.time.split('|')[0])}</p>}</div>
      <Lookup label={a.project} path="/projects" map={ofProject} chosen={project} onChoose={setProject} optional />
      <Text {...form.bind('location')} label={a.where} optional maxLength={200} />
      <Area {...form.bind('message')} label={a.message} hint={t.common.messageHint} optional rows={3} maxLength={1000} />
    </Form>
  );
}

function Move({ r, onDone }: { r: Detail; onDone: (reference: string) => void }) {
  const { t, f } = useOffice(), a = t.appointment, queries = useQueryClient(), form = useForm<Values>({ day: companyDay(new Date()), message: '', time: '' }), v = form.values;
  return (
    <Form state={form} submit={a.moveSubmit} onSubmit={() => {
      const missing = form.missing('time');
      if (missing.time) return form.refuse(missing);
      const [start, host] = v.time.split('|');
      void form.run(async () => { const made = await api<Schemas['Receipt']>('POST', `/reservations/${r.reference}/move`, { start, host_id: Number(host), message: v.message.trim() || null }); await queries.invalidateQueries(); onDone(made.reference); }, () => { void queries.invalidateQueries(); });
    }}>
      <Text {...form.bind('day')} onValue={(x) => form.setValues({ ...v, day: x, time: '' })} type="date" min={companyDay(new Date())} label={a.day} />
      <div><FreeTimes type={r.type.code} day={v.day} moving={r.reference} chosen={v.time} onChoose={(x) => form.set('time', x)} />{form.problems.time && <p className="field-problem">{form.problems.time}</p>}{v.time && <p className="mt-2 font-semibold" role="status">{a.chosen}: {f.moment(v.time.split('|')[0])}</p>}</div>
      <Area {...form.bind('message')} label={a.message} hint={t.common.messageHint} optional rows={3} maxLength={1000} />
    </Form>
  );
}

export function Appointment({ reference, onOpen }: { reference: string; onOpen: (reference: string) => void }) {
  const { t, f, to, own, manager } = useOffice(), a = t.appointment, [moving, setMoving] = useState(false), path = `/reservations/${reference}`;
  const decide = (step: 'confirm' | 'reject' | 'cancel' | 'keep', title: string, needed: boolean, className = 'button line', text?: string) => (
    <FormButton className={className} spec={() => ({ title, intro: text, submit: a[step], done: t.common.done, fields: [{ kind: 'area', name: 'message', label: a.message, hint: t.common.messageHint, optional: !needed, max: 1000 }], send: (v) => api('POST', `${path}/${step}`, v) })}>{a[step]}</FormButton>
  );
  return (
    <Found query={useGet<Detail>(path)}>{(r) => (moving ? <><p><button type="button" className="text-link" onClick={() => setMoving(false)}>{t.common.back(a.title)}</button></p><h2>{a.moveTitle}</h2><Move r={r} onDone={(next) => { setMoving(false); onOpen(next); }} /></> : (
      <>
        <div><p className="text-lg font-semibold first-letter:uppercase">{f.moment(r.start)}</p><p>{own(r.type)}, {r.type.duration_minutes} min</p><p className="mt-2 flex flex-wrap gap-x-5"><State of="reservation" is={r.status} />{r.cancellation_requested && <Mark tone="wait">{a.cancelAsked}</Mark>}</p></div>
        {r.actions.length > 0 && (
          <div className="actions">
            {r.actions.includes('confirm') && decide('confirm', a.confirmTitle, false, 'button')}
            {r.actions.includes('keep') && decide('keep', a.keepTitle, true, 'button', a.keepText)}
            {r.actions.includes('move') && <button type="button" className="button line" onClick={() => setMoving(true)}>{a.move}</button>}
            {r.actions.includes('reject') && decide('reject', a.rejectTitle, true)}
            {r.actions.includes('cancel') && decide('cancel', a.cancelTitle, !r.cancellation_requested)}
          </div>
        )}
        <Facts items={[
          [a.client, <>{manager ? <Link className="text-link" to={to('officeClient', String(r.client_id))}>{r.client_name}</Link> : r.client_name}<Sample on={r.is_demonstration} /></>], [t.request.email, <a className="text-link" href={`mailto:${r.client_email}`}>{r.client_email}</a>], [t.request.phone, r.client_phone],
          [a.host, r.host_name], [a.where, r.location ?? a.office], [a.project, r.project_reference && <Link className="text-link" to={to('officeProject', r.project_reference)}>{r.project_title}</Link>], [t.request.reference, r.reference],
          [a.clientNote, r.client_note], [a.cancelReason, r.cancellation_reason], [a.message_sent, r.message],
          [a.movedFrom, r.moved_from && <button type="button" className="text-link" onClick={() => onOpen(r.moved_from!)}>{r.moved_from}</button>], [a.movedTo, r.moved_to && <button type="button" className="text-link" onClick={() => onOpen(r.moved_to!)}>{r.moved_to}</button>],
        ]} />
        <Part title={t.common.history}><ol className="lines">{r.history.map((h, i) => <li key={i}><div><b className="font-semibold">{a.log[h.action.split('.').at(-1)!] ?? h.action}</b>{h.after && h.after in t.status.reservation && `: ${t.status.reservation[h.after as 'PENDING']}`}<p className="quiet small">{f.briefMoment(h.created_at)}{h.by && `, ${h.by}`}</p></div></li>)}</ol></Part>
      </>
    ))}</Found>
  );
}

const toneNow = (r: Row) => (r.cancellation_requested || r.status === 'PENDING' ? 'wait' : r.status === 'CONFIRMED' ? 'good' : 'idle');
const HOUR = 46;
/** One week with the hours of the day. Appointments at the same time stand side by side. */
function Week({ rows, monday, onOpen }: { rows: Row[]; monday: string; onOpen: (reference: string) => void }) {
  const { t, f, own, lang } = useOffice(), days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)), today = companyDay(new Date());
  const live = rows.filter((r) => r.status !== 'CANCELLED' && r.status !== 'REJECTED'), at = live.map((r) => ({ r, day: companyDay(r.start), a: companyMinutes(r.start), b: companyMinutes(r.end) }));
  const first = Math.min(8, ...at.map((x) => Math.floor(x.a / 60))), last = Math.max(18, ...at.map((x) => Math.ceil(x.b / 60))), hours = Array.from({ length: last - first }, (_, i) => first + i);
  const head = new Intl.DateTimeFormat(`${lang}-CA`, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const lanes = (day: string) => { const list = at.filter((x) => x.day === day).sort((x, y) => x.a - y.a), ends: number[] = []; const placed = list.map((x) => { let lane = ends.findIndex((e) => e <= x.a); if (lane < 0) lane = ends.length; ends[lane] = x.b; return { ...x, lane }; }); return { placed, count: Math.max(1, ends.length) }; };
  return (
    <div className="week" tabIndex={0} role="region" aria-label={t.appointment.week}>
      <div className="hours" aria-hidden="true">{hours.map((h) => <span key={h} style={{ height: HOUR }}>{String(h).padStart(2, '0')}:00</span>)}</div>
      {days.map((d) => { const { placed, count } = lanes(d); return (
        <section key={d} data-today={d === today || undefined} aria-label={f.fullDay(d)}>
          <h2>{head.format(new Date(d))}</h2>
          <ul style={{ height: hours.length * HOUR }}>
            {placed.map(({ r, a, b, lane }) => (
              <li key={r.reference} style={{ top: ((a - first * 60) / 60) * HOUR, height: Math.max(30, ((b - a) / 60) * HOUR - 2), left: `${(lane / count) * 100}%`, width: `${100 / count}%` }}>
                <button type="button" data-tone={toneNow(r)} onClick={() => onOpen(r.reference)} aria-label={`${f.time(r.start)}, ${own(r.type)}, ${r.client_name}, ${r.host_name}, ${t.status.reservation[r.status]}`}><b>{f.time(r.start)}</b> {r.client_name}<span>{own(r.type)}</span></button>
              </li>
            ))}
          </ul>
        </section>
      ); })}
    </div>
  );
}

/** The same week on a phone: one day under the other. */
function Agenda({ rows, monday, onOpen }: { rows: Row[]; monday: string; onOpen: (reference: string) => void }) {
  const { t, f, own } = useOffice(), today = companyDay(new Date()), live = rows.filter((r) => r.status !== 'CANCELLED' && r.status !== 'REJECTED');
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, list: live.filter((r) => companyDay(r.start) === day) })).filter((d) => d.list.length);
  return days.length > 0 && (
    <div className="agenda" role="region" aria-label={t.appointment.week}>
      {days.map(({ day, list }) => (
        <section key={day} data-today={day === today || undefined}>
          <h2>{f.fullDay(day)}</h2>
          <ul>{list.map((r) => (
            <li key={r.reference}><button type="button" data-tone={toneNow(r)} onClick={() => onOpen(r.reference)}>
              <b>{f.time(r.start)}</b><span>{r.client_name}<span>{own(r.type)}, {(r.cancellation_requested ? t.appointment.cancelAsked : t.status.reservation[r.status]).toLowerCase()}</span></span>
            </button></li>
          ))}</ul>
        </section>
      ))}
    </div>
  );
}

const narrow = () => matchMedia('(width < 48rem)');
const watchNarrow = (tell: () => void) => { const m = narrow(); m.addEventListener('change', tell); return () => m.removeEventListener('change', tell); };

export function AppointmentsPage() {
  const { t, f, own, admin, manager } = useOffice(), a = t.appointment, { get, set } = useFilters(), today = companyDay(new Date()), [booking, setBooking] = useState(false);
  const view = get('view') === 'list' ? 'list' : 'week', monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(get('week')) ? get('week') : today), host = get('host'), open = get('open');
  const people = useGet<PageOf<Schemas['EmployeeRow']>>(manager ? '/employees?page_size=100&sort=name' : null).data?.items.filter((p) => p.takes_appointments) ?? [];
  const week = useGet<PageOf<Row>>(view === 'week' ? `/reservations?from=${monday}&to=${addDays(monday, 6)}&page_size=100&sort=start${host ? `&host=${host}` : ''}` : null);
  const Days = useSyncExternalStore(watchNarrow, () => narrow().matches) ? Agenda : Week;
  const byHost: Filter[] = people.length > 1 ? [{ kind: 'choice', name: 'host', label: a.host, all: a.everyone, options: people.map((p) => [String(p.id), p.name]) }] : [];
  const show = (reference: string) => set({ open: reference });
  const columns: Column<Row>[] = [
    { name: 'when', label: a.when, sort: 'start', nowrap: true, cell: (r) => <button type="button" className="link first-letter:uppercase" onClick={() => show(r.reference)}>{f.briefMoment(r.start)}</button> },
    { name: 'client', label: a.client, sort: 'client', cell: (r) => <>{r.client_name}<Sample on={r.is_demonstration} /></> },
    { name: 'what', label: a.what, hide: 'far', cell: (r) => own(r.type) },
    { name: 'host', label: a.host, sort: 'host', hide: 'far', cell: (r) => r.host_name },
    { name: 'where', label: a.where, hide: 'farther', cell: (r) => r.project_title ?? r.location ?? a.office },
    { name: 'status', label: a.status, sort: 'status', cell: (r) => (r.cancellation_requested ? <Mark tone="wait">{a.cancelAsked}</Mark> : <State of="reservation" is={r.status} />) },
  ];
  return (
    <>
      <Head title={a.title}>{admin && <button type="button" className="button" aria-haspopup="dialog" onClick={() => setBooking(true)}>{a.book}</button>}</Head>
      <div className="tabs" role="group" aria-label={t.task.view}><button type="button" aria-pressed={view === 'week'} onClick={() => set({ view: '', status: '', q: '', waiting: '' })}>{a.week}</button><button type="button" aria-pressed={view === 'list'} onClick={() => set({ view: 'list', week: '' })}>{a.list}</button></div>
      {view === 'list' ? <List path="/reservations" label={a.title} columns={columns} id={(r) => r.reference} empty={a.empty} order="-start" filters={[{ kind: 'search', name: 'q', label: a.find }, { kind: 'choice', name: 'status', label: a.status, options: Object.entries(t.status.reservation) }, ...byHost, { kind: 'flag', name: 'waiting', label: a.waiting }]} /> : (
        <>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4"><h2 aria-live="polite">{f.brief(monday)} – {f.brief(addDays(monday, 6))}</h2><div className="actions"><button type="button" className="button line" onClick={() => set({ week: addDays(monday, -7) })}>{a.previousWeek}</button><button type="button" className="button line" onClick={() => set({ week: '' })}>{a.thisWeek}</button><button type="button" className="button line" onClick={() => set({ week: addDays(monday, 7) })}>{a.nextWeek}</button></div></div>
            {byHost.length > 0 && <Filters filters={byHost} />}
          </div>
          <Loaded query={week}>{(page) => <Days rows={page.items} monday={monday} onOpen={show} />}</Loaded>
          {week.data?.items.length === 0 && <p className="quiet mt-3">{a.noneThisWeek}</p>}
        </>
      )}
      <Panel title={t.appointment.title} open={open !== ''} onClose={() => set({ open: '' })}>{open && <Appointment key={open} reference={open} onOpen={show} />}</Panel>
      <Panel title={a.bookTitle} open={booking} onClose={() => setBooking(false)}>{booking && <Book onDone={(reference) => { setBooking(false); show(reference); }} />}</Panel>
    </>
  );
}
