import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client.ts';
import { errorText, fieldTexts, useAccountText } from './text.ts';

export interface FormField {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'tel' | 'password';
  autoComplete: string;
  optional?: boolean;
  hint?: string;
  value?: string;
  maxLength?: number;
  options?: Record<string, string>;
}
type Values = Record<string, string>;

function Input({ field, id, problem }: { field: FormField; id: string; problem?: string }) {
  const t = useAccountText().labels, [shown, setShown] = useState(false);
  const secret = field.type === 'password';
  const common = { id, name: field.name, className: 'input', autoComplete: field.autoComplete, defaultValue: field.value, 'aria-invalid': problem ? true : undefined, 'aria-required': field.optional ? undefined : true, 'aria-describedby': [field.hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(' ') || undefined };
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-semibold">{field.label}{field.optional && <span className="font-normal"> ({t.optional})</span>}</label>
        {secret && <button type="button" className="text-link text-base" aria-pressed={shown} aria-label={`${shown ? t.hide : t.show}: ${field.label}`} onClick={() => setShown(!shown)}>{shown ? t.hide : t.show}</button>}
      </div>
      {field.options
        ? <select {...common}>{Object.entries(field.options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
        : <input {...common} type={secret && shown ? 'text' : field.type ?? 'text'} maxLength={field.maxLength} spellCheck={secret || field.type === 'email' ? false : undefined} autoCapitalize={secret || field.type === 'email' ? 'none' : undefined} />}
      {field.hint && !problem && <p id={`${id}-hint`} className="mt-1.5 text-base">{field.hint}</p>}
      {problem && <p id={`${id}-problem`} className="field-problem">{problem}</p>}
    </div>
  );
}

/** A form that shows what the API refused next to the field concerned, in the language of the page. */
export function AccountForm({ fields, submit, send, done }: { fields: FormField[]; submit: string; send: (values: Values) => Promise<string | void>; done?: string }) {
  const t = useAccountText(), id = useId(), form = useRef<HTMLFormElement>(null);
  const [problems, setProblems] = useState<Values>({}), [message, setMessage] = useState<{ text: string; bad: boolean }>();
  const [busy, setBusy] = useState(false);

  function refuse(found: Values, text: string) {
    setProblems(found);
    setMessage({ text, bad: true });
    const first = fields.find((f) => found[f.name]);
    if (first) (form.current?.elements.namedItem(first.name) as HTMLElement | null)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget, data = new FormData(element);
    const values = Object.fromEntries(fields.map((f) => [f.name, f.type === 'password' ? String(data.get(f.name) ?? '') : String(data.get(f.name) ?? '').trim()]));
    const missing = Object.fromEntries(fields.filter((f) => !f.optional && !values[f.name]).map((f) => [f.name, t.fields.missing]));
    if (Object.keys(missing).length) return refuse(missing, t.errors.VALIDATION_FAILED);
    setBusy(true); setProblems({}); setMessage(undefined);
    try {
      await send(values);
      if (done) {
        setMessage({ text: done, bad: false });
        for (const f of fields) if (f.type === 'password') (element.elements.namedItem(f.name) as HTMLInputElement).value = '';
      }
    } catch (error) {
      refuse(error instanceof ApiError ? fieldTexts(t, error) : {}, errorText(t, error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-5">
      {fields.map((f) => <Input key={f.name} field={f} id={`${id}-${f.name}`} problem={problems[f.name]} />)}
      <div role={message?.bad ? 'alert' : 'status'} className="empty:-mt-5">{message && <p className="form-message" data-bad={message.bad || undefined}>{message.text}</p>}</div>
      <button type="submit" className="button justify-self-start" aria-disabled={busy || undefined}>{submit}</button>
    </form>
  );
}
