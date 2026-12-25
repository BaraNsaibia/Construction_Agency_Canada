import { Link, useParams } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { Prose } from '../assistant/Prose.tsx';
import { useAssistant } from '../assistant/surface.tsx';
import { isFigure, useValues, type Row } from '../assistant/values.tsx';
import { Months } from './charts.tsx';
import { Found, Part, TitleBlock } from './kit.tsx';
import { useGet, useOffice } from './use-office.ts';

const LONG = new Set(['reasons', 'delay_reasons', 'description', 'levels', 'additional_requirements', 'source']);
/** Rows of a report as a table. The first column says what a row is about; the others are the fields that occur. */
function Section({ name, rows }: { name: string; rows: Row[] }) {
  const { t } = useAssistant(), { show, label, names, head } = useValues(), title = t.sections[name] ?? name;
  if (name === 'requests_by_month') return <Part title={title}><Months months={rows.map((r) => ({ ...r, month: `${String(r.month)}-01` })) as unknown as Schemas['Month'][]} /></Part>;
  const heads = rows.map(head), columns = [...new Set(rows.flatMap((row, i) => names(row, heads[i].used)))];
  return (
    <Part title={title}>
      <div className="table-scroll" role="region" aria-label={title} tabIndex={0}>
        <table className="grid-table">
          <thead><tr><th scope="col">{t.page.about}</th>{columns.map((c) => <th key={c} scope="col" className={isFigure(c) ? 'end' : ''}>{label(c)}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i}><th scope="row">{heads[i].to ? <Link to={heads[i].to!}>{heads[i].title}</Link> : heads[i].title}</th>{columns.map((c) => <td key={c} className={isFigure(c) ? 'end' : LONG.has(c) ? 'long' : ''}>{row[c] === undefined || (Array.isArray(row[c]) && !(row[c] as unknown[]).length) ? '–' : show(c, row[c])}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </Part>
  );
}

export function ReportPage() {
  const { slug = '' } = useParams(), { t: office } = useOffice(), { t, f, to, pageOf } = useAssistant(), { show, label, names } = useValues(), p = t.page;
  const report = useGet<Schemas['Report']>(`/assistant/reports/${slug}`);
  return (
    <Found query={report}>{(r) => {
      const about = r.project_reference ?? r.request_reference, facts = r.facts as Row;
      return (
        <article className="report">
          <TitleBlock title={r.title} back={{ to: `${to('officeAgents')}?view=reports`, label: office.nav.officeAgents }} cells={[
            [p.kind, p.kinds[r.kind]], [p.about, about ? <Link to={pageOf(about)!}>{about}</Link> : r.kind === 'project' ? p.all : '–'],
            ...(r.period_start && r.period_end ? [[p.period, p.to(f.brief(r.period_start), f.brief(r.period_end))] as [string, string]] : []),
            [p.created, f.briefMoment(r.created_at)], [p.author, r.created_by],
          ]} />
          <div className="report-bar"><ul>{r.notes.map((n) => <li key={n}>{t.notes[n] ?? n}</li>)}</ul><button type="button" className="button line" onClick={() => print()}>{p.print}</button></div>
          <Part title={p.commentary}><div className="max-w-[72ch]"><Prose text={r.commentary} /></div><p className="quiet small mt-2">{p.written}</p></Part>
          <Part title={p.figures}><dl className="facts big">{names(facts).filter((n) => n !== 'title').map((n) => <div key={n}><dt>{label(n)}</dt><dd>{show(n, facts[n])}</dd></div>)}</dl></Part>
          {r.sections.map((s) => <Section key={s.name} name={s.name} rows={s.rows as Row[]} />)}
        </article>
      );
    }}</Found>
  );
}
