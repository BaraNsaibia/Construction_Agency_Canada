import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError, api, type Schemas } from '../../../api/client.ts';
import { useSignedIn } from '../../../api/signed-in.ts';
import { NoEmail } from '../../../components/NoEmail.tsx';
import { useSite } from '../../../content/live-site.ts';
import { useLocale } from '../../../i18n/index.tsx';
import { useForm, type Values } from '../../account/use-form.ts';

interface State { values: Values; problems: Values; set: (name: string, value: string) => void }

function Field({ state, name, label, wide, optional, type = 'text', autoComplete, max, rows, children }: { state: State; name: string; label: string; wide?: boolean; optional?: boolean; type?: string; autoComplete?: string; max?: number; rows?: number; children?: ReactNode }) {
  const f = useLocale().t.contact.form, id = `r-${name}`, problem = state.problems[name];
  const common = { id, name, className: 'input block', value: state.values[name], maxLength: max, 'aria-required': optional ? undefined : true as const, 'aria-invalid': problem ? true as const : undefined, 'aria-describedby': problem ? `${id}-problem` : undefined };
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}{optional && ` (${f.optional})`}</label>
      {children ? <select {...common} onChange={(e) => state.set(name, e.target.value)}>{children}</select>
        : rows ? <textarea {...common} rows={rows} onChange={(e) => state.set(name, e.target.value)} />
          : <input {...common} type={type} autoComplete={autoComplete} onChange={(e) => state.set(name, e.target.value)} />}
      {problem && <p id={`${id}-problem`} className="field-problem">{problem}</p>}
    </div>
  );
}

const EMPTY = { contact_name: '', contact_email: '', contact_phone: '', service: '', location: '', description: '' };
/** What the API calls the same fields in a question. */
const IN_QUESTION: Record<string, string> = { name: 'contact_name', email: 'contact_email', phone: 'contact_phone', message: 'description' };

function RequestForm({ service, onService }: { service: string; onService: (code: string) => void }) {
  const { t, lang, to } = useLocale(), { services } = useSite(), f = t.contact.form, signedIn = useSignedIn();
  const [question, setQuestion] = useState(false), [sent, setSent] = useState<string | null>(null), title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent !== null) title.current?.focus(); }, [sent]);
  const form = useForm(EMPTY), state: State = {
    // The service can also be chosen further up the page.
    values: { ...form.values, service }, problems: form.problems,
    set: (name, value) => { form.set(name as keyof typeof EMPTY, value); if (name === 'service') onService(value); },
  };
  const v = state.values;
  if (sent !== null) return (
    <div role="status">
      <h2 id="request-title" ref={title} tabIndex={-1} className="title-3 outline-none">{sent ? f.receivedTitle : f.questionTitle}</h2>
      <p className="mt-6 max-w-[48ch] text-xl">{sent ? f.received(sent) : f.questionText}</p>
      <button type="button" className="button line mt-8" onClick={() => { form.set('description', ''); setSent(null); }}>{f.again}</button>
    </div>
  );
  const send = () => {
    const missing = form.missing('contact_name', 'contact_email', ...(question ? [] : ['location'] as const), 'description');
    if (!question && service) delete missing.service; else if (!question) missing.service = form.missing('service').service;
    if (Object.keys(missing).length) return form.refuse(missing);
    void form.run(async () => {
      const phone = v.contact_phone.trim() || null;
      if (question) {
        try { await api('POST', '/public/contact', { name: v.contact_name, email: v.contact_email, phone, message: v.description }); } catch (e) {
          throw e instanceof ApiError ? new ApiError(e.status, e.code, Object.fromEntries(Object.entries(e.fields).map(([k, x]) => [IN_QUESTION[k] ?? k, x])), e.waitSeconds) : e;
        }
        setSent('');
      } else {
        const { reference } = await api<Schemas['Receipt']>('POST', '/public/requests', { ...v, contact_phone: phone, language: lang });
        setSent(reference);
      }
    });
  };
  return (
    <form ref={form.form} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); send(); }} aria-labelledby="request-title">
      <h2 id="request-title" tabIndex={-1} className="title-3 outline-none">{f.title}</h2>
      {signedIn && <p className="form-message mt-6">{f.account} <Link to={to('requestNew')} className="text-link">{f.accountLink}</Link></p>}
      <div className="mt-7 grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <div className="choices sm:col-span-2" role="group" aria-label={f.kind}>
          {[false, true].map((q) => <button key={String(q)} type="button" aria-pressed={question === q} onClick={() => { form.clear(); setQuestion(q); }}>{q ? f.question : f.quote}</button>)}
        </div>
        <Field state={state} name="contact_name" label={f.name} autoComplete="name" max={120} />
        <Field state={state} name="contact_email" label={f.email} type="email" autoComplete="email" max={254} />
        <Field state={state} name="contact_phone" label={f.phone} type="tel" autoComplete="tel" max={30} optional wide={question} />
        {!question && <>
          <Field state={state} name="service" label={f.service}><option value="">{f.choose}</option>{services.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</Field>
          <Field state={state} name="location" label={f.location} max={200} wide />
        </>}
        <Field state={state} name="description" label={question ? f.yourQuestion : f.message} max={4000} rows={5} wide />
        <div role="alert" className="empty:hidden sm:col-span-2">{form.message && <p className="form-message" data-bad>{form.message}</p>}</div>
        <button className="button justify-self-start" type="submit" aria-disabled={form.busy || undefined}>{question ? f.sendQuestion : f.send}</button>
      </div>
    </form>
  );
}

function MapBox({ lat, lon }: { lat: number; lon: number }) {
  const { t } = useLocale(), m = t.contact.map, [shown, setShown] = useState(false);
  const box = [lon - 0.012, lat - 0.006, lon + 0.012, lat + 0.006].map((v) => v.toFixed(4)).join('%2C');
  if (shown) return <iframe className="block h-80 w-full border-0" title={m.title} referrerPolicy="no-referrer" src={`https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat}%2C${lon}`} />;
  return (
    <div className="field flex min-h-48 flex-col items-start justify-end gap-3 p-6" data-field="mist">
      <p className="max-w-[44ch]">{m.note}</p>
      <div className="flex flex-wrap items-center gap-6">
        <button type="button" className="button" onClick={() => setShown(true)}>{m.show}</button>
        <a className="text-link" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`} target="_blank" rel="noreferrer">{m.open}</a>
      </div>
    </div>
  );
}

export function Request({ service, onService }: { service: string; onService: (code: string) => void }) {
  const { t } = useLocale(), c = t.contact, { company, hours } = useSite();
  const details: [string, ReactNode][] = company ? [
    [c.email, <a className="text-link" href={`mailto:${company.email}`}>{company.email}</a>],
    [c.phone, <a className="text-link" href={`tel:${company.phone.replace(/[^+\d]/g, '')}`}>{company.phone}</a>],
    [c.address, company.address],
    ...(hours.length ? [[c.hours, hours.map((h) => <span key={h.days} className="block">{h.days}, {h.hours}</span>)] as [string, ReactNode]] : []),
  ] : [];
  return (
    <section id="request" className="panel field" data-field="paper">
      <div className="wrap grid gap-x-20 gap-y-16 pt-32 pb-28 lg:grid-cols-[1.2fr_1fr]">
        <RequestForm service={service} onService={onService} />
        <div>
          <h2 className="title-3">{t.nav.contact}</h2>
          <dl className="mt-6">{details.map(([name, value]) => <div key={name} className="rule grid grid-cols-[7.5rem_1fr] gap-4 py-3"><dt className="font-semibold">{name}</dt><dd>{value}</dd></div>)}</dl>
          {company?.is_demonstration && <p className="sample mt-2">{t.sample.contact}</p>}
          <NoEmail className="sample mt-2" />
          {company?.latitude && company.longitude && <div className="mt-6"><MapBox lat={Number(company.latitude)} lon={Number(company.longitude)} /></div>}
        </div>
      </div>
    </section>
  );
}
