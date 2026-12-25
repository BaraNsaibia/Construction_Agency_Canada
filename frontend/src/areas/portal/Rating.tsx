import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Star, Stars } from '../../components/Stars.tsx';
import { useForm } from '../account/use-form.ts';
import { Area, Confirm, Form, Text } from './form.tsx';
import { Part, Status } from './kit.tsx';
import { useMe, usePortal } from './use-portal.ts';

type Project = Schemas['ClientProjectDetail'];
type Given = Schemas['ClientRating'];

/** Five stars to choose from: with the mouse, with a finger, or with the arrow keys like any group of choices. */
function StarInput({ id, value, problem, onValue }: { id: string; value: string; problem?: string; onValue: (value: string) => void }) {
  const { t } = usePortal(), r = t.rating, [over, setOver] = useState(0), shown = over || Number(value);
  return (
    <fieldset aria-describedby={problem ? `${id}-problem` : undefined}>
      <legend className="mb-1.5 font-semibold">{r.stars}</legend>
      <div className="star-input" onPointerLeave={() => setOver(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(n); }}>
            <input type="radio" name="stars" value={n} className="sr-only" checked={value === String(n)} onChange={() => onValue(String(n))} />
            <Star on={n <= shown} /><span className="sr-only">{r.outOf(n)}, {r.words[n - 1]}</span>
          </label>
        ))}
        <span aria-hidden="true" className="ml-3 font-semibold">{shown > 0 && r.words[shown - 1]}</span>
      </div>
      {problem && <p id={`${id}-problem`} className="field-problem">{problem}</p>}
    </fieldset>
  );
}

/** Amira Haddad becomes Amira H. It is only a proposal: people choose the name themselves. */
const shortName = (name: string) => name.trim().split(/\s+/).map((word, i) => (i ? `${word[0]}.` : word)).slice(0, 2).join(' ');

function RatingForm({ project, name, onDone, onCancel }: { project: Project; name: string; onDone: () => void; onCancel?: () => void }) {
  const { t, lang } = usePortal(), r = t.rating, queries = useQueryClient(), given = project.rating;
  const form = useForm({ stars: given ? String(given.stars) : '', comment: given?.comment ?? '', may_publish: String(given?.may_publish ?? false), public_name: given?.public_name ?? shortName(name) });
  const open = form.values.may_publish === 'true', stars = form.bind('stars');
  const send = () => {
    const missing = { ...(form.values.stars ? {} : { stars: r.pick }), ...(open ? form.missing('public_name') : {}) };
    if (Object.keys(missing).length) return form.refuse(missing);
    void form.run(async () => {
      await api('PUT', `/portal/projects/${project.reference}/rating`, { stars: Number(form.values.stars), comment: form.values.comment.trim() || null, language: lang, may_publish: open, public_name: open ? form.values.public_name : null });
      await queries.invalidateQueries();
      onDone();
    });
  };
  return (
    <>
      {given?.is_published && <p className="mb-6 max-w-[60ch]">{r.again}</p>}
      <Form state={form} onSubmit={send} submit={given ? r.save : r.send} extra={onCancel && <button type="button" className="button line" onClick={onCancel}>{r.keep}</button>}>
        <StarInput id={stars.id} value={stars.value} problem={stars.problem} onValue={stars.onValue} />
        <Area {...form.bind('comment')} label={r.comment} hint={r.commentHint} optional rows={4} maxLength={1000} />
        <div>
          <label className="flex items-start gap-3 font-semibold"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={open} onChange={(e) => form.set('may_publish', String(e.target.checked))} />{r.publish}</label>
          <p className="mt-1.5 text-base">{r.publishText}</p>
        </div>
        {open && <Text {...form.bind('public_name')} label={r.name} hint={r.nameHint} maxLength={60} autoComplete="given-name" />}
      </Form>
    </>
  );
}

function GivenRating({ rating, reference, onChange }: { rating: Given; reference: string; onChange: () => void }) {
  const { t, f } = usePortal(), r = t.rating, queries = useQueryClient(), [asking, setAsking] = useState(false);
  const withdraw = async () => { await api('DELETE', `/portal/projects/${reference}/rating`); setAsking(false); await queries.invalidateQueries(); };
  return (
    <div className="grid max-w-[64ch] justify-items-start gap-4">
      <Stars value={rating.stars} label={r.outOf(rating.stars)} className="text-[1.75rem]" />
      {rating.comment && <p className="text-xl whitespace-pre-wrap">{rating.comment}</p>}
      <div>
        <Status tone={rating.is_published ? 'good' : rating.may_publish ? 'active' : 'idle'}>{rating.is_published ? r.published(rating.public_name ?? '') : rating.may_publish ? r.waiting(rating.public_name ?? '') : r.private}</Status>
        <p className="mt-1 text-base">{r.given(f.day(rating.rated_at))}</p>
      </div>
      <div className="flex flex-wrap gap-3"><button type="button" className="button line" onClick={onChange}>{r.change}</button><button type="button" className="text-link min-h-11 px-2" aria-haspopup="dialog" onClick={() => setAsking(true)}>{r.withdraw}</button></div>
      <Sheet title={r.withdrawTitle} field="white" open={asking} onOpenChange={setAsking}><Confirm text={r.withdrawText} keep={r.keep} confirm={r.withdraw} onKeep={() => setAsking(false)} onConfirm={withdraw} /></Sheet>
    </div>
  );
}

/** What the client thinks of the work, in their own words. It reaches the website only if they allow it here. */
export function Rating({ project }: { project: Project }) {
  const { t } = usePortal(), r = t.rating, me = useMe(), { hash } = useLocation(), box = useRef<HTMLDivElement>(null), [editing, setEditing] = useState(false), [saved, setSaved] = useState(false), given = project.rating;
  const shown = !!me.data && (project.can_rate || !!given);
  useEffect(() => { if (shown && hash === '#rating') document.getElementById('rating')?.scrollIntoView(); }, [shown, hash]);
  if (!shown) return null;
  const done = () => { setEditing(false); setSaved(true); box.current?.focus(); };
  return (
    <Part title={r.title} id="rating">
      <div ref={box} tabIndex={-1} className="outline-none">
        <p role="status" className="empty:hidden mb-5 font-semibold">{saved && given && !editing ? r.thanks : ''}</p>
        {given && !editing ? <GivenRating rating={given} reference={project.reference} onChange={() => { setEditing(true); setSaved(false); }} /> : (
          <>
            {!given && <p className="mb-6 max-w-[60ch]">{project.status === 'COMPLETED' ? r.finished : r.running}</p>}
            <RatingForm project={project} name={me.data!.full_name} onDone={done} onCancel={given ? () => setEditing(false) : undefined} />
          </>
        )}
      </div>
    </Part>
  );
}
