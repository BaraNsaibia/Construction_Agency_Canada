import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useAssistant } from './surface.tsx';

export type Row = Record<string, unknown>;

const MONEY = new Set(['amount', 'unit_price', 'budget', 'spent', 'remaining', 'estimated_budget', 'cost_at_this_pace', 'subtotal', 'contingency', 'before_tax', 'tax', 'total', 'spent_in_period', 'material_amount', 'labour_amount', 'equipment_amount', 'subcontract_amount', 'other_amount']);
/** Sums of a whole project read better without cents. */
const WHOLE = new Set(['budget', 'spent', 'remaining', 'estimated_budget', 'cost_at_this_pace', 'spent_in_period']);
const DATES = new Set(['deadline', 'start_date', 'completed_on', 'reached_on', 'end_at_this_pace', 'desired_start', 'valid_until', 'priced_on', 'week_of', 'day', 'written_on', 'last_activity']);
const MOMENTS = new Set(['start', 'end', 'received', 'issued_at']);
const HOURS = new Set(['planned_hours', 'capacity_hours', 'hours_that_week', 'their_hours', 'their_capacity', 'assignee_hours', 'assignee_capacity']);
const CODES = new Set(['project_status', 'task_status', 'request_status', 'quotation_status', 'appointment_status', 'remark_status', 'priority', 'suggested_priority', 'category', 'problem', 'conflict', 'budget_state', 'reason', 'reasons', 'delay_reasons']);
/** Numbers of rows, and what the head of a row already says. */
const HIDDEN = new Set(['report_id', 'service_code', 'time_zone', 'version']);
/** The figures that stand at the end of their column in a table. */
export const isFigure = (name: string) => MONEY.has(name) || HOURS.has(name) || /_pct$|^days_|_points$|quantity|_tasks$|^missing_prices$|^(tasks|projects|requests|appointments|remarks|messages|received|approved|rejected|open_requests)$/.test(name);

/** Shows one value of a tool result by the name of its field. */
export function useValues() {
  const a = useAssistant(), { t, f, codes, pageOf } = a, v = t.value;
  const code = (value: string, name?: string) => (name && codes[name]?.[value]) ?? t.codes[value] ?? codes.other?.[value] ?? value;
  const show = (name: string, value: unknown): ReactNode => {
    if (value === null || value === undefined || value === '') return '–';
    if (typeof value === 'boolean') return value ? v.yes : v.no;
    if (name === 'quotations' && Array.isArray(value)) return value.map((x) => String(x).split(': ')).map(([q, s]) => `${q}, ${code(s, 'quotation_status').toLowerCase()}`).join('; ');
    if (name === 'levels' && Array.isArray(value)) return value.map((x) => String(x).split(': ')).map(([n, pct]) => `${v.level(Number(n))} ${f.percent(parseFloat(pct))}`).join(', ');
    if (name === 'free_starts' && Array.isArray(value)) return value.map((x) => f.time(String(x))).join(', ');
    if (name === 'news' && Array.isArray(value)) return value.map((x, i) => <span key={i} className="block">{String(x).replace(/^(\d{4}-\d\d-\d\d): /, (_, d: string) => `${f.brief(d)}, `)}</span>);
    if (Array.isArray(value)) return value.map((x) => (CODES.has(name) ? code(String(x), name) : String(x))).join(name === 'team' ? '; ' : ', ');
    const text = String(value);
    if (CODES.has(name)) return code(text, name);
    if (typeof value === 'string' && pageOf(text)) return <Link to={pageOf(text)!}>{text}</Link>;
    if (MONEY.has(name)) return WHOLE.has(name) ? f.money(text) : f.cents(text);
    if (name.endsWith('_pct')) return f.percent(text);
    if (HOURS.has(name)) return v.hours(f.number(text));
    // In the figures per month, received is a count and not a moment.
    if (DATES.has(name)) return f.brief(text);
    if (MOMENTS.has(name) && /^\d{4}-\d\d-\d\dT/.test(text)) return f.briefMoment(text);
    if (name === 'month') return f.month(`${text}-01`);
    if (name === 'behind_points') return v.points(f.number(text));
    if (name === 'duration_minutes') return v.minutes(text);
    if (name.startsWith('days_')) return v.days(Number(text));
    return typeof value === 'number' || name === 'quantity' ? f.number(text) : text;
  };
  const label = (name: string) => t.fields[name] ?? name;
  /** The fields of a row worth showing, without those already used in its head. */
  const names = (row: Row, used: Set<string> = new Set()) => Object.keys(row).filter((name) => !name.endsWith('_id') && !HIDDEN.has(name) && !used.has(name) && !(Array.isArray(row[name]) && !(row[name] as unknown[]).length));

  /** What a row is about, with the page that shows it. */
  const head = (row: Row): { title: ReactNode; to?: string; used: Set<string> } => {
    const s = (name: string) => String(row[name] ?? ''), id = (name: string) => (row[`${name}_id`] === undefined ? undefined : String(row[`${name}_id`]));
    const office = a.side === 'office', of = (title: ReactNode, to: string | undefined, ...used: string[]) => ({ title, to, used: new Set(used) });
    if (row.task) return of(s('task'), office && id('task') ? a.to('officeTask', id('task')) : undefined, 'task', 'project_title');
    if (row.milestone) return of(s('milestone'), undefined, 'milestone');
    if (row.news) return of(s('news'), undefined, 'news');
    if (row.missing_price) return of(`${label('missing_price')}: ${s('missing_price')}`, undefined, 'missing_price');
    if (row.name) return of(s('name'), undefined, 'name');
    if (row.quotation) return of(s('quotation'), pageOf(s('quotation')), 'quotation');
    if (row.conflict) return of(code(s('conflict'), 'conflict'), undefined, 'conflict');
    if (row.appointment) return of(`${f.briefMoment(s('start'))}${row.type ? `, ${s('type')}` : ''}`, pageOf(s('appointment')), 'start', 'type', 'end', 'appointment');
    if (row.remark) return of(s('subject') || s('remark'), pageOf(s('remark')), 'subject', 'remark');
    if (row.request) return of(row.client ? `${s('client')}, ${s('location')}` : `${s('service')}, ${s('location')}`, pageOf(s('request')), 'request', 'location', ...(row.client ? ['client'] : ['service']));
    if (row.project_title) return of(s('project_title'), pageOf(s('project')), 'project_title', 'project');
    if (row.employee) return of(s('employee'), office && id('employee') ? a.to('officeEmployee', id('employee')) : undefined, 'employee');
    if (row.client) return of(s('client'), office && id('client') ? a.to('officeClient', id('client')) : undefined, 'client');
    for (const name of ['service', 'month', 'week_of', 'day', 'start', 'project_status', 'category', 'request_status']) if (row[name]) return of(show(name, row[name]), undefined, name);
    return of('–', undefined);
  };
  return { show, label, names, head, code };
}

/** Small facts in a line: the quiet word says what the value is. */
export function Pairs({ row, used }: { row: Row; used?: Set<string> }) {
  const { show, label, names } = useValues();
  return <dl className="pairs">{names(row, used).map((name) => <div key={name}><dt>{label(name)}</dt><dd>{show(name, row[name])}</dd></div>)}</dl>;
}
