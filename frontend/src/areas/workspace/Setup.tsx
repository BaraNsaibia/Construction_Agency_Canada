import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Settings } from '../account/AccountPage.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { loadSite } from '../../content/live-site.ts';
import { companyDay } from '../portal/formats.ts';
import { AccountState, AccountSwitch } from './Clients.tsx';
import { ChangeRole, Invite } from './Employees.tsx';
import { FormButton, type FieldSpec, type Sent } from './fields.tsx';
import { Facts, Head, Mark, Part, Sample } from './kit.tsx';
import { List, Table, type Column } from './List.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

const OfferState = ({ on }: { on: boolean }) => { const s = useOffice().t.setup; return on ? <Mark tone="good">{s.isActive}</Mark> : <Mark tone="idle">{s.off}</Mark>; };

export function ServicesPage() {
  const { t, own } = useOffice(), s = t.setup, services = useGet<Schemas['ServiceRow'][]>('/services'), kinds = useGet<Schemas['AppointmentTypeRow'][]>('/appointment-types');
  const names = (x?: { name_en: string; name_fr: string }): FieldSpec[] => [{ kind: 'text', name: 'name_en', label: s.nameEn, value: x?.name_en, max: 80 }, { kind: 'text', name: 'name_fr', label: s.nameFr, value: x?.name_fr, max: 80 }];
  const code: FieldSpec = { kind: 'text', name: 'code', label: s.code, hint: s.codeHint, max: 40 };
  const offered = (on: boolean): FieldSpec => ({ kind: 'check', name: 'is_active', label: s.isActive, value: String(on) });
  const service = (x?: Schemas['ServiceRow']): FieldSpec[] => [...names(x), { kind: 'area', name: 'summary_en', label: s.summaryEn, value: x?.summary_en, optional: true, max: 400 }, { kind: 'area', name: 'summary_fr', label: s.summaryFr, value: x?.summary_fr, optional: true, max: 400 }, { kind: 'number', name: 'position', label: s.position, value: String(x?.position ?? (services.data?.length ?? 0) + 1) }, offered(x?.is_active ?? true)];
  const ofService = (v: Sent) => ({ ...v, summary_en: v.summary_en ?? '', summary_fr: v.summary_fr ?? '', position: Number(v.position) }), ofKind = (v: Sent) => ({ ...v, duration_minutes: Number(v.duration_minutes) });
  const kind = (x?: Schemas['AppointmentTypeRow']): FieldSpec[] => [...names(x), { kind: 'number', name: 'duration_minutes', label: s.minutes, value: String(x?.duration_minutes ?? 60) }, offered(x?.is_active ?? true)];
  return (
    <>
      <Head title={s.services} intro={s.servicesText}><FormButton className="button" spec={() => ({ title: s.newService, submit: t.common.add, fields: [code, ...service()], send: (v) => api('POST', '/services', ofService(v)) })}>{s.newService}</FormButton></Head>
      <Loaded query={services}>{(rows) => (!rows.length ? <p>{s.noServices}</p> : <Table label={s.services} rows={rows} id={(x) => x.code} columns={[
        { name: 'name', label: s.item, cell: (x) => <><b className="font-semibold">{own(x)}</b><span className="quiet small block">{x.code}</span></> }, { name: 'summary', label: t.project.description, hide: 'far', cell: (x) => <span className="block max-w-[70ch] py-1">{own({ name_en: x.summary_en, name_fr: x.summary_fr })}</span> },
        { name: 'state', label: t.request.status, cell: (x) => <OfferState on={x.is_active} /> }, { name: 'edit', label: t.common.actions, end: true, cell: (x) => <FormButton className="text-link" label={`${t.common.edit}: ${own(x)}`} spec={() => ({ title: own(x), submit: t.common.save, fields: service(x), send: (v) => api('PATCH', `/services/${x.code}`, ofService(v)) })}>{t.common.edit}</FormButton> },
      ]} />)}</Loaded>
      <div className="mt-8"><Part title={s.kinds} action={<FormButton spec={() => ({ title: s.newKind, submit: t.common.add, fields: [code, ...kind()], send: (v) => api('POST', '/appointment-types', ofKind(v)) })}>{s.newKind}</FormButton>}>
        <p className="quiet mb-3">{s.kindsText}</p>
        <Loaded query={kinds}>{(rows) => (!rows.length ? <p>{s.noKinds}</p> : <Table label={s.kinds} rows={rows} id={(x) => x.code} columns={[
          { name: 'name', label: s.item, cell: (x) => <><b className="font-semibold">{own(x)}</b><span className="quiet small block">{x.code}</span></> }, { name: 'minutes', label: s.minutes, end: true, cell: (x) => x.duration_minutes },
          { name: 'state', label: t.request.status, cell: (x) => <OfferState on={x.is_active} /> }, { name: 'edit', label: t.common.actions, end: true, cell: (x) => <FormButton className="text-link" label={`${t.common.edit}: ${own(x)}`} spec={() => ({ title: own(x), submit: t.common.save, fields: kind(x), send: (v) => api('PATCH', `/appointment-types/${x.code}`, ofKind(v)) })}>{t.common.edit}</FormButton> },
        ]} />)}</Loaded>
      </Part></div>
    </>
  );
}

export function PricesPage() {
  const { t, f } = useOffice(), s = t.setup, kinds = Object.entries(t.costCategory).filter(([k]) => k !== 'OTHER');
  const fields = (x?: Schemas['CostItemRow']): FieldSpec[] => [
    { kind: 'text', name: 'name', label: s.item, value: x?.name, max: 160 }, { kind: 'choice', name: 'category', label: s.category, value: x?.category, options: kinds }, { kind: 'text', name: 'unit', label: s.unit, value: x?.unit, max: 20 }, { kind: 'money', name: 'unit_price', label: s.price, value: x?.unit_price },
    { kind: 'text', name: 'source', label: s.source, value: x?.source, max: 200 }, { kind: 'date', name: 'priced_on', label: s.pricedOn, value: x?.priced_on ?? companyDay(new Date()) }, { kind: 'check', name: 'is_active', label: s.inUse, value: String(x?.is_active ?? true) },
  ];
  const columns: Column<Schemas['CostItemRow']>[] = [
    { name: 'name', label: s.item, sort: 'name', cell: (x) => <><b className="font-semibold">{x.name}</b><Sample on={x.is_demonstration} /><span className="quiet small block">{x.code}</span></> }, { name: 'category', label: s.category, sort: 'category', hide: 'far', cell: (x) => t.costCategory[x.category] },
    { name: 'price', label: s.price, sort: 'unit_price', end: true, nowrap: true, cell: (x) => f.cents(x.unit_price) }, { name: 'unit', label: s.unit, cell: (x) => x.unit }, { name: 'source', label: s.source, hide: 'farther', cell: (x) => x.source }, { name: 'priced', label: s.pricedOn, sort: 'priced_on', nowrap: true, hide: 'far', cell: (x) => f.brief(x.priced_on) },
    { name: 'state', label: t.request.status, hide: 'far', cell: (x) => (x.is_active ? <Mark tone="good">{s.inUse}</Mark> : <Mark tone="idle">{s.off}</Mark>) }, { name: 'edit', label: t.common.actions, end: true, cell: (x) => <FormButton className="text-link" label={`${t.common.edit}: ${x.name}`} spec={() => ({ title: x.name, submit: t.common.save, fields: fields(x), send: (v) => api('PATCH', `/cost-items/${x.code}`, v) })}>{t.common.edit}</FormButton> },
  ];
  return <><Head title={s.prices} intro={s.pricesText}><FormButton className="button" spec={() => ({ title: s.newPrice, submit: t.common.add, fields: [{ kind: 'text', name: 'code', label: s.code, max: 40 }, ...fields()], send: (v) => api('POST', '/cost-items', v) })}>{s.newPrice}</FormButton></Head><List path="/cost-items" label={s.prices} filters={[{ kind: 'search', name: 'q', label: s.findPrice }, { kind: 'choice', name: 'category', label: s.category, options: kinds }, { kind: 'choice', name: 'is_active', label: t.request.status, options: [['true', s.inUse], ['false', s.off]] }]} columns={columns} id={(x) => x.code} empty={s.noPrices} order="name" /></>;
}

const links = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => { const at = line.search(/\S+$/); return { name: line.slice(0, at).trim(), url: line.slice(at) }; });
/** 18 | years in business | 18 | ans d’activité */
const figures = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => { const [value_en = '', label_en = '', value_fr = '', label_fr = ''] = line.split('|').map((x) => x.trim()); return { value_en, label_en, value_fr, label_fr }; });
export function WebsitePage() {
  const { t, to, lang } = useOffice(), s = t.setup, company = useGet<Schemas['Company'] | null>('/company'), site = useGet<Schemas['Site']>('/public/site');
  const save = async (v: Record<string, unknown>) => {
    await api('PATCH', '/company', { ...v, latitude: v.latitude || null, longitude: v.longitude || null, social_links: links(String(v.social_links ?? '')), figures: figures(String(v.figures ?? '')) });
    loadSite();
  };
  return (
    <>
      <Head title={s.website} />
      <Loaded query={company}>{(c) => (
        <Part title={s.company} action={<FormButton spec={() => ({
          title: s.company, intro: s.companyText, submit: t.common.save, send: save,
          fields: [
            { kind: 'text', name: 'name', label: s.companyName, value: c?.name, max: 120 }, { kind: 'email', name: 'email', label: s.email, value: c?.email, max: 254 }, { kind: 'tel', name: 'phone', label: s.phone, value: c?.phone, max: 30 }, { kind: 'text', name: 'address', label: s.address, value: c?.address, max: 200 },
            { kind: 'text', name: 'latitude', label: s.latitude, hint: s.placeHint, value: c?.latitude ?? '', optional: true, max: 10 }, { kind: 'text', name: 'longitude', label: s.longitude, value: c?.longitude ?? '', optional: true, max: 10 },
            { kind: 'area', name: 'social_links', label: s.social, hint: s.socialHint, value: c?.social_links.map((l) => `${l.name} ${l.url}`).join('\n'), optional: true, max: 1500 },
            { kind: 'area', name: 'figures', label: s.figures, hint: s.figuresHint, value: c?.figures.map((x) => [x.value_en, x.label_en, x.value_fr, x.label_fr].join(' | ')).join('\n'), optional: true, max: 700 },
          ],
        })}>{c ? t.common.edit : s.enter}</FormButton>}>
          {!c && <p>{s.companyMissing}</p>}
          {c?.is_demonstration && <p className="mb-4"><Mark tone="wait">{s.sampleNote}</Mark></p>}
          {c && <Facts items={[[s.companyName, c.name], [s.email, c.email], [s.phone, c.phone], [s.address, c.address], [s.map, c.latitude && c.longitude && <a className="text-link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=16/${c.latitude}/${c.longitude}`}>{Number(c.latitude)}, {Number(c.longitude)}</a>], [s.social, c.social_links.length ? c.social_links.map((l) => l.name).join(', ') : null], [s.figures, c.figures.length ? c.figures.map((x) => `${x[`value_${lang}`]} ${x[`label_${lang}`]}`).join(', ') : null]]} />}
        </Part>
      )}</Loaded>
      <div className="mt-6"><Part title={s.published}>
        <p className="quiet mb-3">{s.publishedText}</p>
        <Loaded query={site}>{(x) => (x.projects.length ? <ul className="lines">{x.projects.map((p) => <li key={p.slug}><div><Link to={to('project', p.slug)}>{p.title}</Link><Sample on={p.is_demonstration} /><p className="quiet small">{t.category[p.category]}, {p.location}</p></div></li>)}</ul> : <p>{s.noPublished}</p>)}</Loaded>
      </Part></div>
    </>
  );
}

export function UsersPage() {
  const { t, f, me } = useOffice(), u = t.user;
  const columns: Column<PageOf<Schemas['UserOut']>['items'][number]>[] = [
    { name: 'name', label: u.name, cell: (x) => <><b className="font-semibold">{x.full_name}</b><Sample on={x.is_demonstration} /><span className="quiet small block">{x.email}</span></> }, { name: 'role', label: u.role, cell: (x) => t.role[x.role] }, { name: 'created', label: u.created, nowrap: true, hide: 'farther', cell: (x) => f.brief(x.created_at) },
    { name: 'state', label: u.state, hide: 'far', cell: (x) => <AccountState of={x} /> },
    { name: 'actions', label: t.common.actions, end: true, cell: (x) => (x.email === me.email ? <span className="quiet">{t.common.you}</span> : <span className="actions justify-end !gap-x-4">{x.role !== 'CLIENT' && <ChangeRole className="text-link" user={x.id} name={x.full_name} role={x.role} />}<AccountSwitch className="text-link" id={x.id} active={x.is_active} /></span>) },
  ];
  return <><Head title={u.title}><Invite /></Head><List path="/users" label={u.title} filters={[{ kind: 'search', name: 'q', label: u.find }, { kind: 'choice', name: 'role', label: u.role, options: Object.entries(t.role) }, { kind: 'choice', name: 'is_active', label: u.state, options: [['true', t.client.active], ['false', t.client.inactive]] }]} columns={columns} id={(x) => x.id} empty={u.empty} order="" /></>;
}

export function AccountPage() {
  const { t, me } = useOffice();
  return <><Head title={t.nav.account} intro={t.role[me.role]} /><Settings me={me} /></>;
}
