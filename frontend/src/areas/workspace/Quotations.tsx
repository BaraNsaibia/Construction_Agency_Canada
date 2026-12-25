import { use, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client.ts';
import { useForm, type Values } from '../account/use-form.ts';
import { Area, Text } from '../portal/form.tsx';
import { Lookup, type Found as Choice } from './fields.tsx';
import { Ask, Facts, Found, Head, Mark, Part, State, TitleBlock } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { Say, useGet, useOffice } from './use-office.ts';

type Row = Schemas['StaffQuotation'];
type Detail = Schemas['StaffQuotationDetail'];
interface Line { key: number; description: string; quantity: string; unit: string; unit_price: string; cost_item: string | null }

export function QuotationsPage() {
  const { t, f, to } = useOffice(), q = t.quotation;
  const filters: Filter[] = [{ kind: 'search', name: 'q', label: q.find }, { kind: 'choice', name: 'status', label: t.request.status, options: Object.entries(t.status.quotation) }];
  const columns: Column<Row>[] = [
    { name: 'reference', label: q.reference, nowrap: true, cell: (x) => <Link to={to('officeQuotation', x.reference)}>{x.reference}</Link> },
    { name: 'for', label: q.for, cell: (x) => <>{x.contact_name}<span className="quiet small block">{x.location}</span></> },
    { name: 'kind', label: q.kind, hide: 'farther', cell: (x) => (x.is_preliminary ? q.preliminary : q.official) },
    { name: 'total', label: q.total, sort: 'total', end: true, nowrap: true, hide: 'far', cell: (x) => f.cents(x.total) },
    { name: 'valid', label: q.valid, sort: 'valid_until', nowrap: true, hide: 'farther', cell: (x) => (x.valid_until ? f.brief(x.valid_until) : '–') },
    { name: 'created', label: q.created, sort: 'created_at', nowrap: true, hide: 'far', cell: (x) => f.brief(x.created_at) },
    { name: 'status', label: t.request.status, cell: (x) => <State of="quotation" is={x.status} /> },
  ];
  return <><Head title={q.title} /><List path="/quotations" label={q.title} filters={filters} columns={columns} id={(x) => x.reference} empty={q.empty} order="-created_at" /></>;
}

/** The server keeps the tax rate as a share, people read it as a percentage. */
const percentage = (share: string) => String(Number((Number(share) * 100).toFixed(3)));
/** Amounts are counted in cents and rounded half up for each line, exactly like the server. Only the server's sums are ever sent. */
const amount = (text: string) => { const n = parse(text); return n === undefined ? undefined : Number(n); };
const parse = (text: string) => { const plain = text.replace(/[\s$  ]/g, '').replace(/,(?=\d{1,3}$)/, '.').replace(/,/g, ''); return /^\d{1,10}(\.\d{1,3})?$/.test(plain) ? plain : undefined; };
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100);

function Editor({ q }: { q: Detail }) {
  const { t, f, lang } = useOffice(), x = t.quotation, queries = useQueryClient(), say = use(Say), navigate = useNavigate(), { to } = useOffice(), next = useRef(0);
  const start = (): Line[] => q.lines.map((l) => ({ key: next.current++, description: l.description, quantity: local(l.quantity), unit: l.unit, unit_price: local(l.unit_price), cost_item: l.cost_item }));
  const local = (n: string) => { const plain = String(Number(n)); return lang === 'fr' ? plain.replace('.', ',') : plain; };
  const [lines, setLines] = useState(start), [official, setOfficial] = useState(!q.is_preliminary), [bad, setBad] = useState<Record<string, true>>({}), [touched, setTouched] = useState(false);
  const form = useForm<Values>({ notes: q.notes ?? '', valid_until: q.valid_until ?? '', tax_rate: local(percentage(q.tax_rate)) }, () => setTouched(true));
  useEffect(() => {
    if (!touched) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [touched]);
  const put = (key: number, to: Partial<Line>) => { setLines((l) => l.map((line) => (line.key === key ? { ...line, ...to } : line))); setTouched(true); setBad({}); };
  const add = (line: Partial<Line> = {}) => { setLines((l) => [...l, { key: next.current++, description: '', quantity: '1', unit: '', unit_price: '', cost_item: null, ...line }]); setTouched(true); };
  const sum = (l: Line) => { const a = amount(l.quantity), b = amount(l.unit_price); return a === undefined || b === undefined ? undefined : cents(a * b); };
  const subtotal = lines.reduce((n, l) => n + (sum(l) ?? 0), 0), rate = amount(form.values.tax_rate) ?? 0, tax = Math.round(subtotal * rate / 100);

  const save = () => {
    const wrong: Record<string, true> = {};
    for (const l of lines) {
      if (!l.description.trim()) wrong[`${l.key}-description`] = true;
      if (!l.unit.trim()) wrong[`${l.key}-unit`] = true;
      if (!amount(l.quantity)) wrong[`${l.key}-quantity`] = true;
      if (amount(l.unit_price) === undefined) wrong[`${l.key}-unit_price`] = true;
    }
    setBad(wrong);
    const percent = amount(form.values.tax_rate), tax_rate = percent !== undefined && percent <= 100 ? (percent / 100).toFixed(5) : undefined;
    if (tax_rate === undefined) return form.refuse({ tax_rate: t.fields.amount });
    if (Object.keys(wrong).length) return form.refuse({});
    void form.run(async () => {
      await api('PATCH', `/quotations/${q.reference}`, { version: q.version, is_preliminary: !official, tax_rate, notes: form.values.notes.trim() || null, valid_until: form.values.valid_until || null, lines: lines.map((l) => ({ description: l.description.trim(), quantity: parse(l.quantity), unit: l.unit.trim(), unit_price: parse(l.unit_price), cost_item: l.cost_item })) });
      // The quotation can be sent only once this page holds what the server saved, so the amount in the question is the real one.
      await queries.invalidateQueries();
      setTouched(false); say(t.common.saved);
    });
  };
  const cell = (l: Line, name: 'description' | 'quantity' | 'unit' | 'unit_price', label: string, i: number, className = '') => (
    <input className={`input ${className}`} aria-label={`${label}, ${i + 1}`} aria-invalid={bad[`${l.key}-${name}`]} value={l[name]} maxLength={name === 'description' ? 300 : 20} inputMode={name === 'quantity' || name === 'unit_price' ? 'decimal' : undefined} onChange={(e) => put(l.key, { [name]: e.target.value })} />
  );
  return (
    <div className="record">
      <form ref={form.form} noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Part title={x.lines} action={<button type="button" className="button line" onClick={() => add()}>{x.addLine}</button>}>
          {lines.length === 0 ? <p className="quiet">{x.noLines}</p> : (
            <div className="table-scroll">
              <table className="grid-table quote-lines">
                <thead><tr><th scope="col">{x.item}</th><th scope="col">{x.quantity}</th><th scope="col">{x.unit}</th><th scope="col">{x.price}</th><th scope="col" className="end">{x.sum}</th><th><span className="sr-only">{t.common.remove}</span></th></tr></thead>
                <tbody>{lines.map((l, i) => { const n = sum(l); return (
                  <tr key={l.key}><td className="wide-cell">{cell(l, 'description', x.item, i)}</td><td data-label={x.quantity}>{cell(l, 'quantity', x.quantity, i, 'text-right')}</td><td data-label={x.unit}>{cell(l, 'unit', x.unit, i)}</td><td data-label={x.price}>{cell(l, 'unit_price', x.price, i, 'text-right')}</td><td className="end nowrap" data-label={x.sum}>{n === undefined ? '–' : f.cents(n / 100)}</td><td className="end"><button type="button" className="text-link" aria-label={x.removeLine(i + 1)} onClick={() => { setLines((all) => all.filter((o) => o.key !== l.key)); setTouched(true); }}>{t.common.remove}</button></td></tr>
                ); })}</tbody>
              </table>
            </div>
          )}
          <div className="mt-4 grid items-start gap-6 sm:grid-cols-2">
            <Lookup label={x.fromList} hint={x.priceNote} path="/cost-items?is_active=true" chosen={null} map={(c: Schemas['CostItemRow']): Choice => ({ value: JSON.stringify(c), label: c.name, detail: `${c.code}, ${f.cents(c.unit_price)} / ${c.unit}` })}
              onChoose={(found) => { if (!found) return; const c = JSON.parse(found.value) as Schemas['CostItemRow']; add({ description: c.name, unit: c.unit, unit_price: local(c.unit_price), cost_item: c.code }); }} />
            <dl className="sums"><div><dt>{x.subtotal}</dt><dd>{f.cents(subtotal / 100)}</dd></div><div><dt>{x.tax} ({f.number(rate)} %)</dt><dd>{f.cents(tax / 100)}</dd></div><div><dt>{x.total}</dt><dd>{f.cents((subtotal + tax) / 100)}</dd></div></dl>
          </div>
        </Part>
        <Part title={t.common.details}>
          <div className="grid max-w-[40rem] gap-5">
            <div className="grid gap-5 sm:grid-cols-2"><Text {...form.bind('valid_until')} type="date" label={x.valid} optional /><Text {...form.bind('tax_rate')} label={x.taxRate} inputMode="decimal" /></div>
            <Area {...form.bind('notes')} label={x.notes} optional rows={4} maxLength={4000} />
            <div><label className="check"><input type="checkbox" checked={!official} onChange={(e) => { setOfficial(!e.target.checked); setTouched(true); }} />{x.isPreliminary}</label><p className="quiet mt-1 text-base">{x.isPreliminaryText}</p></div>
          </div>
        </Part>
        <div role="alert" className="mt-5 empty:hidden">{form.message && <p className="form-message" data-bad>{form.message}</p>}</div>
        <p className="mt-5"><button type="submit" className="button" aria-disabled={form.busy || undefined}>{x.save}</button></p>
      </form>
      <aside>
        <Part title={t.common.actions}>
          <div className="action-list">
            {q.can_issue && (touched ? <p>{x.unsaved}</p> : <Ask className="button" title={x.issueTitle} text={x.issueText(q.contact_name, f.cents(q.total), !q.is_preliminary)} confirm={x.issue} step={() => api('POST', `/quotations/${q.reference}/issue?version=${q.version}`)}>{x.issue}</Ask>)}
            {!q.has_account && <p>{x.noAccount}</p>}
            <Ask title={x.deleteTitle} text={x.deleteText} confirm={t.common.delete} bad step={async () => { await api('DELETE', `/quotations/${q.reference}?version=${q.version}`); setTouched(false); navigate(to('officeRequest', q.request_reference), { replace: true }); }}>{t.common.delete}</Ask>
          </div>
        </Part>
        <Origin q={q} />
      </aside>
    </div>
  );
}

function Origin({ q }: { q: Detail }) {
  const { t, f, to } = useOffice(), x = t.quotation;
  return <Part title={t.common.details}><Facts items={[[x.request, <Link className="text-link" to={to('officeRequest', q.request_reference)}>{q.request_reference}</Link>], [x.by, q.created_by], [x.issuedBy, q.issued_by], [x.answered, q.answered_at && f.briefMoment(q.answered_at)]]} /></Part>;
}

function Sent({ q }: { q: Detail }) {
  const { t, f } = useOffice(), x = t.quotation;
  return (
    <div className="record">
      <div>
        <Part title={x.lines}>
          <div className="table-scroll">
            <table className="grid-table">
              <thead><tr><th scope="col">{x.item}</th><th scope="col" className="end far">{x.quantity}</th><th scope="col" className="far">{x.unit}</th><th scope="col" className="end far">{x.price}</th><th scope="col" className="end">{x.sum}</th></tr></thead>
              <tbody>{q.lines.map((l, i) => <tr key={i}><td>{l.description}<span className="near quiet small">{f.number(l.quantity)} {l.unit} × {f.cents(l.unit_price)}</span></td><td className="end far">{f.number(l.quantity)}</td><td className="far">{l.unit}</td><td className="end nowrap far">{f.cents(l.unit_price)}</td><td className="end nowrap">{f.cents(l.total)}</td></tr>)}</tbody>
            </table>
          </div>
          <dl className="sums mt-4 ml-auto max-w-80"><div><dt>{x.subtotal}</dt><dd>{f.cents(q.subtotal)}</dd></div><div><dt>{x.tax} ({f.number(percentage(q.tax_rate))} %)</dt><dd>{f.cents(q.tax)}</dd></div><div><dt>{x.total}</dt><dd>{f.cents(q.total)}</dd></div></dl>
        </Part>
        {q.notes && <Part title={x.notes}><p className="max-w-[80ch] whitespace-pre-wrap">{q.notes}</p></Part>}
      </div>
      <aside><Origin q={q} /></aside>
    </div>
  );
}

export function QuotationPage() {
  const { t, f, to } = useOffice(), x = t.quotation, { slug = '' } = useParams();
  return (
    <Found query={useGet<Detail>(`/quotations/${slug}`)}>{(q) => (
      <>
        <TitleBlock title={q.reference} line={`${q.contact_name}, ${q.location}`} back={{ to: to('officeQuotations'), label: x.title }} cells={[
          [t.request.status, <State of="quotation" is={q.status} />], [x.kind, <Mark tone={q.is_preliminary ? 'wait' : 'good'}>{q.is_preliminary ? x.preliminary : x.official}</Mark>], [x.total, f.cents(q.total)], [x.valid, q.valid_until && f.brief(q.valid_until)], [q.issued_at ? x.sent : x.created, f.brief(q.issued_at ?? q.created_at)],
        ]} />
        {q.can_edit ? <Editor key={q.version} q={q} /> : <Sent q={q} />}
      </>
    )}</Found>
  );
}
