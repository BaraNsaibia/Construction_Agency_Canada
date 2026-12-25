import { useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react';
import { errorText, useAccountText } from '../account/text.ts';
import type { FormState } from '../account/use-form.ts';
import { usePortal } from './use-portal.ts';

interface FieldProps { name: string; id: string; value: string; onValue: (value: string) => void; problem?: string; label: string; hint?: string; optional?: boolean; maxLength?: number }

function Frame({ id, label, hint, problem, optional, children }: Pick<FieldProps, 'id' | 'label' | 'hint' | 'problem' | 'optional'> & { children: ReactNode }) {
  const { t } = usePortal();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}{optional && <span className="font-normal"> ({t.common.optional})</span>}</label>
      {children}
      {hint && !problem && <p id={`${id}-hint`} className="mt-1.5 text-base">{hint}</p>}
      {problem && <p id={`${id}-problem`} className="field-problem">{problem}</p>}
    </div>
  );
}
const common = ({ id, name, value, hint, problem, optional, maxLength }: FieldProps) => ({
  id, name, value, maxLength, className: 'input', 'aria-invalid': problem ? true as const : undefined, 'aria-required': optional ? undefined : true as const, 'aria-describedby': problem ? `${id}-problem` : hint ? `${id}-hint` : undefined,
});

export const Text = ({ type = 'text', autoComplete = 'off', inputMode, min, ...p }: FieldProps & { type?: 'text' | 'tel' | 'email' | 'date' | 'time'; autoComplete?: string; inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']; min?: string }) => (
  <Frame {...p}><input {...common(p)} type={type} autoComplete={autoComplete} inputMode={inputMode} min={min} onChange={(e) => p.onValue(e.target.value)} /></Frame>
);
export const Area = ({ rows = 5, ...p }: FieldProps & { rows?: number }) => <Frame {...p}><textarea {...common(p)} rows={rows} onChange={(e) => p.onValue(e.target.value)} /></Frame>;
export const Choice = ({ options, empty, ...p }: FieldProps & { options: [string, string][]; empty?: string }) => (
  <Frame {...p}><select {...common(p)} onChange={(e) => p.onValue(e.target.value)}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></Frame>
);

export function Form({ state, onSubmit, children, submit, extra }: { state: Pick<FormState, 'form' | 'message' | 'busy'>; onSubmit: () => void; children: ReactNode; submit: string; extra?: ReactNode }) {
  return (
    <form ref={state.form} noValidate className="grid grid-cols-[minmax(0,36rem)] gap-6" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
      {children}
      <div role="alert" className="empty:hidden">{state.message && <p className="form-message" data-bad>{state.message}</p>}</div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3"><button type="submit" className="button" aria-disabled={state.busy || undefined}>{submit}</button>{extra}</div>
    </form>
  );
}

/** A question in a side panel, for steps that cannot be taken back at once. */
export function Confirm({ text, keep, confirm, onKeep, onConfirm, children }: { text: string; keep: string; confirm: string; onKeep: () => void; onConfirm: () => Promise<void>; children?: ReactNode }) {
  const texts = useAccountText(), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const act = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onConfirm(); } catch (e) { setError(errorText(texts, e)); setBusy(false); }
  };
  return (
    <div className="grid gap-6 p-(--gutter)">
      <p>{text}</p>{children}
      <div role="alert" className="empty:hidden">{error && <p className="form-message" data-bad>{error}</p>}</div>
      <div className="flex flex-wrap gap-3"><button type="button" className="button" aria-disabled={busy || undefined} onClick={act}>{confirm}</button><button type="button" className="button line" onClick={onKeep}>{keep}</button></div>
    </div>
  );
}
