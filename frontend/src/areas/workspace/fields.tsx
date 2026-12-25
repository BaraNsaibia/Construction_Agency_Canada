import { useQuery, useQueryClient } from '@tanstack/react-query';
import { use, useId, useState, type ReactNode } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { useForm, type Values } from '../account/use-form.ts';
import { parseMoney } from '../portal/formats.ts';
import { Area, Choice, Form, Text } from '../portal/form.tsx';
import { Panel } from './kit.tsx';
import { Say, useOffice, type PageOf } from './use-office.ts';

export interface Found { value: string; label: string; detail?: string }

/** Finds one record by typing. Works like a list box: arrows, Enter, Escape. */
export function Lookup({ label, path, map, chosen, onChoose, hint, problem, name, optional }: { label: string; path: string; map: (item: never) => Found; chosen: Found | null; onChoose: (found: Found | null) => void; hint?: string; problem?: string; name?: string; optional?: boolean }) {
  const { t } = useOffice(), id = useId(), [text, setText] = useState<string | null>(null), [at, setAt] = useState(0), open = text !== null;
  const query = `${path}${path.includes('?') ? '&' : '?'}page_size=8&q=${encodeURIComponent(text ?? '')}`;
  const found = useQuery({ queryKey: [query], queryFn: () => api<PageOf<never>>('GET', query), enabled: open, placeholderData: (old) => old }).data?.items.map(map) ?? [];
  const pick = (x: Found | null) => { onChoose(x); setText(null); };
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}{optional && <span className="font-normal"> ({t.common.optional})</span>}</label>
      <div className="lookup" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setText(null); }}>
        <input id={id} name={name} className="input" role="combobox" autoComplete="off" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined} aria-invalid={problem ? true : undefined} aria-describedby={problem || hint ? `${id}-hint` : undefined}
          placeholder={t.common.typeToFind} value={text ?? chosen?.label ?? ''} onFocus={(e) => { setText(''); setAt(0); e.target.select(); }} onChange={(e) => { setText(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (!open) { if (e.key === 'ArrowDown') { e.preventDefault(); setText(''); } return; }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % Math.max(1, found.length)); }
            if (e.key === 'Enter' && found[at]) { e.preventDefault(); pick(found[at]); }
            if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setText(null); }
          }} />
        {open && <ul id={`${id}-list`} role="listbox" aria-label={label}>{found.length ? found.map((x, i) => <li key={x.value} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); pick(x); }}><b className="font-semibold">{x.label}</b>{x.detail && <span className="quiet small block">{x.detail}</span>}</li>) : <li className="quiet" role="option" aria-selected={false} aria-disabled="true">{t.common.noMatch}</li>}</ul>}
      </div>
      {optional && chosen && !open && <button type="button" className="text-link small mt-1" onClick={() => pick(null)}>{t.common.remove}</button>}
      {problem ? <p id={`${id}-hint`} className="field-problem">{problem}</p> : hint && <p id={`${id}-hint`} className="mt-1 text-base">{hint}</p>}
    </div>
  );
}
export const ofClient = (c: Schemas['ClientRow']): Found => ({ value: String(c.id), label: c.name, detail: [c.company_name, c.email].filter(Boolean).join(', ') });
export const ofEmployee = (e: Schemas['EmployeeRow']): Found => ({ value: String(e.id), label: e.name, detail: e.job_title });
export const ofProject = (p: Schemas['ProjectRow']): Found => ({ value: p.reference, label: p.title, detail: p.reference });
export const ofTask = (x: Schemas['TaskRow']): Found => ({ value: String(x.id), label: x.name, detail: x.assignee_name ?? undefined });
export const PEOPLE = '/employees?is_active=true';

export type FieldSpec = { name: string; label: string; hint?: string; value?: string; optional?: boolean; max?: number; when?: (values: Values) => boolean } & (
  { kind: 'text' | 'email' | 'tel' | 'date' | 'time' | 'money' | 'number' | 'area' } | { kind: 'choice'; options: [string, string][]; empty?: string } | { kind: 'check' } | { kind: 'lookup'; path: string; map: (item: never) => Found; shown?: string });
/** What a form sends: empty fields as null, numbers and amounts written the way the API reads them. */
export type Sent = Record<string, string | boolean | null>;

export interface FormSpec { title: string; intro?: ReactNode; fields: FieldSpec[]; submit: string; done?: string; send: (values: Sent) => Promise<unknown>; bad?: boolean; children?: ReactNode; after?: () => void }

function Fields({ spec, onClose }: { spec: FormSpec; onClose: () => void }) {
  const { t } = useOffice(), say = use(Say), queries = useQueryClient();
  const form = useForm<Values>(Object.fromEntries(spec.fields.map((x) => [x.name, x.value ?? (x.kind === 'check' ? 'false' : '')])));
  const [names, setNames] = useState<Values>(Object.fromEntries(spec.fields.flatMap((x) => (x.kind === 'lookup' && x.shown ? [[x.name, x.shown]] : []))));
  const shown = spec.fields.filter((x) => !x.when || x.when(form.values));
  const submit = () => {
    const problems = form.missing(...shown.filter((x) => !x.optional && x.kind !== 'check').map((x) => x.name)), sent: Sent = {};
    for (const x of shown) {
      const v = form.values[x.name].trim();
      if (x.kind === 'check') sent[x.name] = v === 'true';
      else if ((x.kind === 'money' || x.kind === 'number') && v) {
        // A refund carries a minus sign in front.
        const negative = /^[-−]/.test(v), amount = parseMoney(v.replace(/^[-−]\s*/, ''));
        if (amount === undefined) problems[x.name] = t.fields.amount; else sent[x.name] = negative ? `-${amount}` : amount;
      } else sent[x.name] = v || null;
    }
    if (Object.keys(problems).length) return form.refuse(problems);
    void form.run(async () => {
      await spec.send(sent);
      say(spec.done ?? t.common.saved);
      onClose();
      spec.after?.();
      await queries.invalidateQueries();
    });
  };
  return (
    <>
      {spec.intro && <div>{spec.intro}</div>}
      <Form state={form} onSubmit={submit} submit={spec.submit} extra={<button type="button" className="tool" onClick={onClose}>{t.common.cancel}</button>}>
        {shown.map((x) => {
          const common = { ...form.bind(x.name), label: x.label, hint: x.hint, optional: x.optional, maxLength: x.max };
          if (x.kind === 'area') return <Area key={x.name} {...common} rows={4} />;
          if (x.kind === 'choice') return <Choice key={x.name} {...common} options={x.options} empty={x.empty ?? (x.value === undefined ? t.common.choose : undefined)} />;
          if (x.kind === 'check') return <div key={x.name}><label className="check"><input type="checkbox" name={x.name} checked={form.values[x.name] === 'true'} onChange={(e) => form.set(x.name, String(e.target.checked))} />{x.label}</label>{x.hint && <p className="mt-1 text-base">{x.hint}</p>}</div>;
          if (x.kind === 'lookup') return <Lookup key={x.name} name={x.name} label={x.label} hint={x.hint} optional={x.optional} problem={form.problems[x.name]} path={x.path} map={x.map} chosen={form.values[x.name] ? { value: form.values[x.name], label: names[x.name] ?? form.values[x.name] } : null} onChoose={(found) => { form.set(x.name, found?.value ?? ''); setNames((n) => ({ ...n, [x.name]: found?.label ?? '' })); }} />;
          return <Text key={x.name} {...common} type={x.kind === 'money' || x.kind === 'number' ? 'text' : x.kind} inputMode={x.kind === 'money' || x.kind === 'number' ? 'decimal' : undefined} />;
        })}
        {spec.children}
      </Form>
    </>
  );
}

/** A form in a side panel, described by its fields. It is made anew each time it opens, so it starts from the current values. */
export const FormPanel = ({ spec, open, onClose }: { spec: () => FormSpec; open: boolean; onClose: () => void }) => {
  const s = open ? spec() : null;
  return <Panel title={s?.title ?? ''} open={open} onClose={onClose}>{s && <Fields spec={s} onClose={onClose} />}</Panel>;
};

/** A button that opens a form. */
export function FormButton({ spec, children, className = 'button line', label }: { spec: () => FormSpec; children: ReactNode; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={className} aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>{children}</button><FormPanel spec={spec} open={open} onClose={() => setOpen(false)} /></>;
}
