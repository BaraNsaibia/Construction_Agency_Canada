import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api, type Schemas } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { Calendar } from './Calendar.tsx';
import { useForm } from '../account/use-form.ts';
import { Area, Choice, Confirm, Form, Text } from './form.tsx';
import { Empty, Facts, Page, Part, Status, TONE } from './kit.tsx';
import { isLive, useAppointmentTypes, usePortal, useProjects, useReservations } from './use-portal.ts';

type Reservation = Schemas['ClientReservation'];

function Appointment({ r, onCancel }: { r: Reservation; onCancel: () => void }) {
  const { t, f, lang, to } = usePortal(), a = t.appointment, name = r.type[`name_${lang}`], label = `${name}, ${f.moment(r.start)}`;
  return (
    <li className="portal-row !items-start">
      <div>
        <h3>{f.moment(r.start)}</h3>
        <p>{name}, {a.minutes(r.type.duration_minutes)}{r.location && `. ${r.location}`}</p>
        <p className="text-base">{r.project_title && `${r.project_title}. `}{r.host && `${a.with} ${r.host}. `}{r.reference}</p>
        {r.message && <p className="mt-2 max-w-[56ch]"><b>{a.from}:</b> {r.message}</p>}
        {r.can_change && <div className="mt-3 flex gap-6"><Link to={to('appointmentMove', r.reference)} className="text-link" aria-label={`${a.move}: ${label}`}>{a.move}</Link><button type="button" className="text-link" aria-label={`${a.cancel}: ${label}`} onClick={onCancel}>{a.cancel}</button></div>}
      </div>
      <Status tone={r.cancellation_requested ? 'wait' : TONE.reservation[r.status]}>{r.moved_to ? a.moved : r.cancellation_requested && r.status === 'CONFIRMED' ? a.cancelAsked : a.status[r.status]}</Status>
    </li>
  );
}

export function AppointmentsPage() {
  const { t, to } = usePortal(), a = t.appointment, reservations = useReservations(), queries = useQueryClient();
  const [cancelling, setCancelling] = useState<Reservation>(), [reason, setReason] = useState('');
  const list = (items: Reservation[]) => <ul>{items.map((r) => <Appointment key={r.reference} r={r} onCancel={() => { setReason(''); setCancelling(r); }} />)}</ul>;
  return (
    <Page title={a.title} action={!!reservations.data?.length && <Link to={to('appointmentNew')} className="button">{a.new}</Link>}>
      <Loaded query={reservations}>{(all) => {
        const coming = all.filter(isLive).reverse(), past = all.filter((r) => !isLive(r));
        if (!all.length) return <Empty text={a.empty} to={to('appointmentNew')} action={a.action} />;
        return <><Part title={a.upcoming}>{coming.length ? list(coming) : <Empty text={t.home.noAppointments} />}</Part>{past.length > 0 && <Part title={a.past}>{list(past)}</Part>}</>;
      }}</Loaded>
      <Sheet title={a.cancelTitle} field="white" open={!!cancelling} onOpenChange={() => setCancelling(undefined)}>
        {cancelling && (
          <Confirm text={cancelling.status === 'PENDING' ? a.cancelPending : a.cancelConfirmed} keep={a.keep} confirm={a.cancelSubmit} onKeep={() => setCancelling(undefined)}
            onConfirm={async () => { await api('POST', `/portal/reservations/${cancelling.reference}/cancel`, { reason: reason.trim() || null }); await queries.invalidateQueries(); setCancelling(undefined); }}>
            <Area name="reason" id="cancel-reason" label={a.reason} optional rows={3} maxLength={1000} value={reason} onValue={setReason} />
          </Confirm>
        )}
      </Sheet>
    </Page>
  );
}

/** What was just asked for. */
const Held = ({ start }: { start: string }) => {
  const { t, f, to } = usePortal(), a = t.appointment;
  return <Page title={a.receivedTitle} intro={<><p className="text-xl font-semibold" role="status">{f.moment(start)}</p><p className="mt-2">{a.received}</p></>}><Link to={to('appointments')} className="button">{a.list}</Link></Page>;
};

function Booking({ types, projects }: { types: Schemas['AppointmentTypeOut'][]; projects: Schemas['ClientProjectRow'][] }) {
  const { t, f, lang, to } = usePortal(), a = t.appointment, queries = useQueryClient(), [held, setHeld] = useState('');
  const open = projects.filter((p) => !['COMPLETED', 'CANCELLED'].includes(p.status));
  const form = useForm({ type: types[0]?.code ?? '', project: open.length === 1 ? open[0].reference : '', start: '', location: '', note: '' }), v = form.values;
  if (held) return <Held start={held} />;
  const send = () => {
    if (!v.start) return form.refuse({}, a.pickTime);
    void form.run(async () => {
      try {
        await api('POST', '/portal/reservations', { type: v.type, start: v.start, project: v.project || null, location: v.location.trim() || null, note: v.note.trim() || null });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'SLOT_TAKEN') { form.set('start', ''); void queries.invalidateQueries({ queryKey: ['/portal/availability'] }); }
        throw e;
      }
      setHeld(v.start);
      void queries.invalidateQueries();
    });
  };
  return (
    <Page title={a.new} back={{ to: to('appointments'), label: a.title }}>
      <Form state={form} onSubmit={send} submit={a.submit}>
        <fieldset>
          <legend className="mb-3 font-semibold">{a.kind}</legend>
          <div className="radio-list">{types.map((x) => <label key={x.code}><input type="radio" name="type" value={x.code} checked={v.type === x.code} onChange={() => form.setValues({ ...v, type: x.code, start: '' })} /><span>{x[`name_${lang}`]}</span><span className="text-base">{a.minutes(x.duration_minutes)}</span></label>)}</div>
        </fieldset>
        {projects.length > 0 && <Choice {...form.bind('project')} label={a.about} empty={a.noProject} options={projects.map((p) => [p.reference, p.title])} />}
        <fieldset className="wide"><legend className="mb-3 font-semibold">{a.when}</legend><Calendar key={v.type} type={v.type} chosen={v.start} onChoose={(s) => form.set('start', s)} /></fieldset>
        <Text {...form.bind('location')} label={a.where} hint={a.whereHint} optional maxLength={200} />
        <Area {...form.bind('note')} label={a.note} optional rows={3} maxLength={1000} />
        {v.start && <Facts items={[[a.chosen, f.moment(v.start)]]} />}
      </Form>
    </Page>
  );
}

export function AppointmentNewPage() {
  const types = useAppointmentTypes(), projects = useProjects();
  return <Loaded query={types}>{(list) => <Loaded query={projects}>{(mine) => <Booking types={list} projects={mine} />}</Loaded>}</Loaded>;
}

export function AppointmentMovePage() {
  const { slug = '' } = useParams(), { t, f, to } = usePortal(), a = t.appointment, reservations = useReservations(), queries = useQueryClient(), navigate = useNavigate();
  const form = useForm({ start: '' }), [held, setHeld] = useState('');
  if (held) return <Held start={held} />;
  return (
    <Loaded query={reservations}>{(all) => {
      const r = all.find((x) => x.reference === slug && x.can_change);
      if (!r) return <Page title={t.common.notFoundTitle}><p className="mb-6">{t.common.notFound}</p><button type="button" className="button" onClick={() => navigate(to('appointments'))}>{a.list}</button></Page>;
      const send = () => {
        const { start } = form.values;
        if (!start) return form.refuse({}, a.pickTime);
        void form.run(async () => {
          await api('POST', `/portal/reservations/${r.reference}/reschedule`, { start });
          setHeld(start);
          void queries.invalidateQueries();
        });
      };
      return (
        <Page title={a.moveTitle} back={{ to: to('appointments'), label: a.title }} intro={<p>{a.moveText(f.moment(r.start))}</p>}>
          <Form state={form} onSubmit={send} submit={a.moveSubmit}><div className="wide"><Calendar type={r.type.code} moving={r.reference} chosen={form.values.start} onChoose={(s) => form.set('start', s)} /></div>{form.values.start && <Facts items={[[a.chosen, f.moment(form.values.start)]]} />}</Form>
        </Page>
      );
    }}</Loaded>
  );
}
