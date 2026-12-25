import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Confirm } from './form.tsx';
import { Status, type Tone } from './kit.tsx';
import { usePortal } from './use-portal.ts';

const TONES: Record<Schemas['ClientQuotation']['status'], Tone> = { DRAFT: 'idle', ISSUED: 'wait', ACCEPTED: 'good', DECLINED: 'bad', EXPIRED: 'idle' };

/** One quotation, line by line, as the team sent it. Only an official one can be answered. */
export function Quotation({ q }: { q: Schemas['ClientQuotation'] }) {
  const { t, f, lang } = usePortal(), x = t.quotation, queries = useQueryClient(), [asking, setAsking] = useState<'accept' | 'decline' | null>(null);
  const rate = Number(q.tax_rate).toLocaleString(`${lang}-CA`, { style: 'percent', maximumFractionDigits: 3 });
  return (
    <article className="quotation" aria-labelledby={q.reference}>
      <header>
        <div><h3 id={q.reference}>{q.reference}{q.is_preliminary && `, ${x.preliminary.toLowerCase()}`}</h3><p className="text-base">{[q.issued_at && x.issued(f.day(q.issued_at)), q.valid_until && x.valid(f.day(q.valid_until)), q.answered_at && x.answered(f.day(q.answered_at))].filter(Boolean).join('. ')}</p></div>
        {(!q.is_preliminary || q.status !== 'ISSUED') && <Status tone={q.status === 'ISSUED' && !q.can_answer ? 'idle' : TONES[q.status]}>{x.status[q.status === 'ISSUED' && !q.can_answer ? 'EXPIRED' : q.status]}</Status>}
      </header>
      {q.is_preliminary && <p className="max-w-[60ch]">{x.preliminaryText}</p>}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby={q.reference}>
        <table>
          <thead><tr><th scope="col">{x.item}</th><th scope="col" className="num">{x.quantity}</th><th scope="col" className="num max-sm:hidden">{x.price}</th><th scope="col" className="num">{x.amount}</th></tr></thead>
          <tbody>{q.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td className="num">{f.number(l.quantity)} {l.unit}</td><td className="num max-sm:hidden">{f.cents(l.unit_price)}</td><td className="num">{f.cents(l.total)}</td></tr>)}</tbody>
        </table>
      </div>
      <dl><div><dt>{x.subtotal}</dt><dd>{f.cents(q.subtotal)}</dd></div><div><dt>{x.tax(rate)}</dt><dd>{f.cents(q.tax)}</dd></div><div className="sum"><dt>{x.total}</dt><dd>{f.cents(q.total)}</dd></div></dl>
      {q.notes && <div><h4 className="font-semibold">{x.notes}</h4><p className="max-w-[64ch] whitespace-pre-wrap">{q.notes}</p></div>}
      {q.can_answer && <div className="flex flex-wrap gap-3"><button type="button" className="button" onClick={() => setAsking('accept')}>{x.accept}</button><button type="button" className="button line" onClick={() => setAsking('decline')}>{x.decline}</button></div>}
      <Sheet title={asking === 'decline' ? x.declineTitle : x.acceptTitle} field="white" open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        {asking && <Confirm text={asking === 'accept' ? x.acceptText(f.cents(q.total)) : x.declineText} keep={x.keep} confirm={x[asking]} onKeep={() => setAsking(null)} onConfirm={async () => { await api('POST', `/portal/quotations/${q.reference}/${asking}`); await queries.invalidateQueries(); setAsking(null); }} />}
      </Sheet>
    </article>
  );
}
