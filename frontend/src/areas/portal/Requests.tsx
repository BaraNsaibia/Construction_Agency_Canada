import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { Conversation } from './Conversation.tsx';
import { FileList, Uploads } from './Files.tsx';
import { Confirm } from './form.tsx';
import { Quotation } from './Quotation.tsx';
import { Empty, Facts, Found, Page, Part, Row, Status, TONE, useServiceName } from './kit.tsx';
import { usePortal, useRequest, useRequests } from './use-portal.ts';

export function RequestsPage() {
  const { t, f, to } = usePortal(), requests = useRequests(), service = useServiceName(), r = t.request;
  return (
    <Page title={r.title} action={!!requests.data?.length && <Link to={to('requestNew')} className="button">{r.new}</Link>}>
      <Loaded query={requests}>{(list) => (list.length ? <ul className="border-t-2">{list.map((x) => <Row key={x.reference} to={to('request', x.reference)} title={`${service(x.service_code)}, ${x.location}`} detail={`${x.reference}, ${f.day(x.created_at)}`} status={<Status tone={TONE.request[x.status]}>{r.status[x.status]}</Status>} />)}</ul> : <Empty text={r.empty} to={to('requestNew')} action={r.action} />)}</Loaded>
    </Page>
  );
}

export function RequestPage() {
  const { slug = '' } = useParams(), { t, f, to } = usePortal(), request = useRequest(slug), service = useServiceName(), r = t.request, queries = useQueryClient();
  const [asking, setAsking] = useState(false);
  return (
    <Found query={request}>{(d) => {
      const open = ['NEW', 'UNDER_REVIEW', 'INFO_REQUESTED'].includes(d.status), question = d.status === 'INFO_REQUESTED' && d.history.findLast((h) => h.status === 'INFO_REQUESTED')?.message;
      return (
        <Page title={d.location} back={{ to: to('requests'), label: r.title }} intro={<p>{service(d.service_code)}. {d.reference}</p>}>
          <Status tone={TONE.request[d.status]}>{r.status[d.status]}</Status>
          {question && <section className="attention field mt-7" data-field="amber"><h2>{r.question}</h2><p className="mt-2 max-w-[60ch] whitespace-pre-wrap">{question}</p><a href="#messages" className="button mt-5">{t.home.answer}</a></section>}
          {d.project_reference && <p className="mt-6">{t.quotation.project} <Link className="text-link" to={to('myProject', d.project_reference)}>{t.quotation.openProject}</Link></p>}
          {d.quotations.length > 0 && <Part title={t.quotation.title} id="quotations">{d.quotations.map((q) => <Quotation key={q.reference} q={q} />)}</Part>}
          <Part title={r.details}>
            <p className="mb-7 max-w-[64ch] whitespace-pre-wrap break-words">{d.description}</p>
            <Facts items={[
              [r.type, d.construction_type], [r.budget, d.estimated_budget && f.money(d.estimated_budget)], [r.start, d.desired_start && f.day(d.desired_start)],
              [r.appointment, d.preferred_appointment && f.moment(d.preferred_appointment)], [r.name, d.contact_name], [r.phone, d.contact_phone], [r.more, d.additional_requirements],
            ]} />
          </Part>
          <Part title={r.files}>
            {d.documents.length > 0 && <div className="mb-6"><FileList files={d.documents} /></div>}
            {(open || !d.documents.length) && <Uploads path={`/portal/requests/${d.reference}/files`} canAdd={open} />}
          </Part>
          <Part title={r.history}>
            <ol className="steps">{d.history.map((h, i) => <li key={i} data-done><p className="font-semibold">{r.status[h.status]}</p><p className="text-base">{f.moment(h.created_at)}</p>{h.message && <p className="mt-1 max-w-[60ch] whitespace-pre-wrap">{h.message}</p>}</li>)}</ol>
          </Part>
          <Conversation kind="request" reference={d.reference} closed={d.status === 'CANCELLED'} />
          {open && <button type="button" className="text-link mt-12" onClick={() => setAsking(true)}>{r.withdraw}</button>}
          <Sheet title={r.withdrawTitle} field="white" open={asking} onOpenChange={setAsking}>
            <Confirm text={r.withdrawText} keep={r.keep} confirm={r.withdraw} onKeep={() => setAsking(false)} onConfirm={async () => { await api('POST', `/portal/requests/${d.reference}/withdraw`); await queries.invalidateQueries(); setAsking(false); }} />
          </Sheet>
        </Page>
      );
    }}</Found>
  );
}
