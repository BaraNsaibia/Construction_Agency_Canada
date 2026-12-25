import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { useSite } from '../../content/live-site.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useAccountText } from '../account/text.ts';
import { forgetDraft, keepDraft, readDraft } from './draft.ts';
import { PickFiles, Uploads } from './Files.tsx';
import { useForm, type Values } from '../account/use-form.ts';
import { Area, Choice, Form, Text } from './form.tsx';
import { companyDay, parseMoney } from './formats.ts';
import { Facts, Page } from './kit.tsx';
import { useMe, usePortal } from './use-portal.ts';

const EMPTY = { service: '', construction_type: '', description: '', additional_requirements: '', location: '', desired_start: '', estimated_budget: '', preferred_date: '', preferred_time: '', contact_name: '', contact_phone: '' };
const STEPS: (keyof typeof EMPTY)[][] = [
  ['service', 'construction_type', 'description', 'additional_requirements'],
  ['location', 'desired_start', 'estimated_budget', 'preferred_date', 'preferred_time'],
  ['contact_name', 'contact_phone'],
  [],
];
const NEEDED = new Set(['service', 'description', 'location', 'contact_name']);

function Sent({ reference, files }: { reference: string; files: File[] }) {
  const { t, to } = usePortal(), r = t.request;
  return (
    <Page title={r.receivedTitle} intro={<p role="status">{r.received(reference)}</p>}>
      {files.length > 0 && <div className="mb-9 max-w-[36rem]"><Uploads path={`/portal/requests/${reference}/files`} initial={files} canAdd={false} keepDone /></div>}
      <div className="flex flex-wrap gap-3"><Link to={to('request', reference)} className="button">{r.view}</Link><Link to={to('appointmentNew')} className="button line">{r.book}</Link></div>
    </Page>
  );
}

function Steps({ me }: { me: Schemas['Me'] }) {
  const { t, f, to } = usePortal(), { services, serviceName } = useSite(), texts = useAccountText(), queries = useQueryClient(), r = t.request, today = companyDay(new Date());
  const [draft] = useState(() => readDraft(me.email)), fresh = { ...EMPTY, contact_name: me.full_name, contact_phone: me.phone ?? '' };
  const form = useForm({ ...fresh, ...Object.fromEntries(Object.entries(draft ?? {}).filter(([k]) => k in EMPTY)) } as typeof EMPTY, (values) => keepDraft(me.email, values));
  const [step, setStep] = useState(0), [files, setFiles] = useState<File[]>([]), [sent, setSent] = useState(''), [resumed, setResumed] = useState(!!draft);
  const heading = useRef<HTMLHeadingElement>(null), first = useRef(true), v = form.values;
  useEffect(() => { if (first.current) first.current = false; else if (!sent) heading.current?.focus(); }, [step, sent]);
  if (sent) return <Sent reference={sent} files={files} />;

  /** Problems of one step that can be known before sending. */
  const check = (n: number): Values => ({
    ...form.missing(...STEPS[n].filter((name) => NEEDED.has(name))),
    ...(n === 1 && v.estimated_budget.trim() && !parseMoney(v.estimated_budget) ? { estimated_budget: texts.fields.invalid } : {}),
    ...(n === 1 && v.preferred_time && !v.preferred_date ? { preferred_date: texts.fields.missing } : {}),
    ...(n === 1 ? Object.fromEntries((['desired_start', 'preferred_date'] as const).filter((d) => v[d] && v[d] < today).map((d) => [d, texts.fields.in_the_past])) : {}),
  });
  const go = (n: number) => { form.clear(); setStep(n); };
  const next = () => {
    const found = check(step);
    if (Object.keys(found).length) return form.refuse(found);
    if (step < 3) return go(step + 1);
    void form.run(async () => {
      const given = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || null]));
      const { reference } = await api<Schemas['Receipt']>('POST', '/portal/requests', { ...given, estimated_budget: parseMoney(v.estimated_budget) ?? null });
      forgetDraft();
      void queries.invalidateQueries();
      setSent(reference);
    }, (fields) => {
      const at = STEPS.findIndex((names) => names.some((name) => fields[name]));
      if (at >= 0) { first.current = true; setStep(at); }
    });
  };
  const change = (n: number) => <button type="button" className="text-link text-base" aria-label={`${t.common.change}: ${r.steps[n]}`} onClick={() => go(n)}>{t.common.change}</button>;
  return (
    <Page title={r.new} back={{ to: to('requests'), label: r.title }}>
      {resumed && step === 0 && <p className="form-message mb-8 max-w-[36rem]">{r.draft} <button type="button" className="text-link" onClick={() => { forgetDraft(); form.setValues(fresh); form.clear(); setResumed(false); }}>{r.discard}</button></p>}
      <p className="font-semibold">{r.step(step + 1, 4)}</p>
      <div className="step-bar" aria-hidden="true">{STEPS.map((_, i) => <i key={i} data-done={i <= step || undefined} />)}</div>
      <h2 ref={heading} tabIndex={-1} className="mt-7 mb-7 outline-none">{r.steps[step]}</h2>
      <Form state={form} onSubmit={next} submit={step < 3 ? t.common.next : r.send} extra={step > 0 && <button type="button" className="text-link" onClick={() => go(step - 1)}>{t.common.back}</button>}>
        {step === 0 && <>
          <Choice {...form.bind('service')} label={r.service} empty={r.choose} options={services.map((s) => [s.code, s.name])} />
          <Text {...form.bind('construction_type')} label={r.type} hint={r.typeHint} optional maxLength={120} />
          <Area {...form.bind('description')} label={r.description} hint={r.descriptionHint} maxLength={4000} />
          <Area {...form.bind('additional_requirements')} label={r.more} optional rows={3} maxLength={4000} />
        </>}
        {step === 1 && <>
          <Text {...form.bind('location')} label={r.location} maxLength={200} autoComplete="street-address" />
          <Text {...form.bind('desired_start')} label={r.start} type="date" min={today} optional />
          <Text {...form.bind('estimated_budget')} label={r.budget} hint={r.budgetHint} inputMode="decimal" optional maxLength={20} />
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-1.5 font-semibold">{r.appointment}</legend>
            <Text {...form.bind('preferred_date')} label={r.date} type="date" min={today} optional />
            <Text {...form.bind('preferred_time')} label={r.time} type="time" optional />
            <p className="text-base sm:col-span-2">{r.appointmentHint}</p>
          </fieldset>
        </>}
        {step === 2 && <>
          <div><p className="mb-3 font-semibold">{r.files} <span className="font-normal">({t.common.optional})</span></p><PickFiles files={files} onFiles={setFiles} /></div>
          <Text {...form.bind('contact_name')} label={r.name} autoComplete="name" maxLength={120} />
          <Text {...form.bind('contact_phone')} label={r.phone} type="tel" autoComplete="tel" optional maxLength={30} />
          <p><span className="font-semibold">{texts.labels.email}</span><br />{me.email}</p>
        </>}
        {step === 3 && <>
          <div className="review"><Facts items={[[r.service, serviceName(v.service)], [r.type, v.construction_type], [r.description, v.description], [r.more, v.additional_requirements]]} />{change(0)}</div>
          <div className="review"><Facts items={[[r.location, v.location], [r.start, v.desired_start && f.day(v.desired_start)], [r.budget, parseMoney(v.estimated_budget) && f.money(parseMoney(v.estimated_budget)!)], [r.appointment, v.preferred_date && `${f.fullDay(v.preferred_date)}${v.preferred_time ? `, ${v.preferred_time}` : ''}`]]} />{change(1)}</div>
          <div className="review"><Facts items={[[r.name, v.contact_name], [r.phone, v.contact_phone], [r.files, files.map((x) => x.name).join(', ')]]} />{change(2)}</div>
        </>}
      </Form>
    </Page>
  );
}

export function RequestNewPage() {
  return <Loaded query={useMe()}>{(me) => <Steps me={me} />}</Loaded>;
}
