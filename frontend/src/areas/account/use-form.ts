import { useId, useRef, useState } from 'react';
import { ApiError } from '../../api/client.ts';
import { errorText, fieldTexts, useAccountText } from './text.ts';

export type Values = Record<string, string>;

/** Values, problems and sending of one form. `check` returns problems by field; the API has the last word. */
export function useForm<V extends Values>(initial: V, onChange?: (values: V) => void) {
  const texts = useAccountText(), id = useId(), form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial), [problems, setProblems] = useState<Values>({}), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);

  const focus = (name: string) => requestAnimationFrame(() => (form.current?.querySelector(`[name="${name}"]`) as HTMLElement | null)?.focus());
  function refuse(found: Values, text = texts.errors.VALIDATION_FAILED) {
    setProblems(found); setMessage(text);
    const first = Object.keys(values).find((name) => found[name]);
    if (first) focus(first);
  }
  const set = (name: keyof V & string, value: string) => {
    const next = { ...values, [name]: value };
    setValues(next); onChange?.(next);
    if (problems[name]) setProblems(({ [name]: _, ...rest }) => rest);
  };
  async function run(send: () => Promise<void>, onRefused?: (fields: Values) => void) {
    if (busy) return;
    setBusy(true); setProblems({}); setMessage('');
    try { await send(); } catch (error) {
      const found = error instanceof ApiError ? fieldTexts(texts, error) : {};
      onRefused?.(found);
      refuse(found, errorText(texts, error));
    } finally { setBusy(false); }
  }
  const missing = (...names: (keyof V & string)[]) => Object.fromEntries(names.filter((n) => !values[n].trim()).map((n) => [n, texts.fields.missing]));
  const bind = (name: keyof V & string) => ({ name, id: `${id}-${name}`, value: values[name], problem: problems[name], onValue: (v: string) => set(name, v) });
  return { form, values, setValues, problems, message, busy, set, refuse, run, missing, bind, clear: () => { setProblems({}); setMessage(''); } };
}
export type FormState = ReturnType<typeof useForm>;
