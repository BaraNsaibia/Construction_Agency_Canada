import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client.ts';
import { COMPANY } from '../../content/site.ts';
import { useLocale } from '../../i18n/index.tsx';
import { AccountForm } from './AccountForm.tsx';
import { Page, Part } from '../portal/kit.tsx';
import { Loaded } from './Loaded.tsx';
import { errorText, useAccountText } from './text.ts';

function Details({ me }: { me: Schemas['Me'] }) {
  const all = useAccountText(), t = all.account, l = all.labels, queries = useQueryClient(), client = me.role === 'CLIENT';
  return (
    <div className="max-w-[30rem]">
      <p className="mb-5"><span className="font-semibold">{l.email}</span><br />{me.email}</p>
      <AccountForm submit={t.saveDetails} done={t.saved} fields={[
        { name: 'full_name', label: l.fullName, autoComplete: 'name', value: me.full_name, maxLength: 120 },
        { name: 'phone', label: l.phone, type: 'tel', autoComplete: 'tel', optional: true, value: me.phone ?? '', maxLength: 30 },
        ...(client ? [{ name: 'company_name', label: l.company, autoComplete: 'organization', optional: true, value: me.company_name ?? '', maxLength: 160 }] : []),
        { name: 'language', label: l.language, autoComplete: 'language', value: me.language, options: t.languages },
      ]} send={async ({ phone, company_name, ...rest }) => {
        const saved = await api<Schemas['Me']>('PATCH', '/auth/me', { ...rest, phone: phone || null, ...(client ? { company_name: company_name || null } : {}) });
        queries.setQueryData(['me'], saved);
      }} />
    </div>
  );
}

function Password({ email }: { email: string }) {
  const all = useAccountText(), queries = useQueryClient();
  return (
    <div className="max-w-[30rem]">
      {/* Tells password managers which account this belongs to. */}
      <input type="text" autoComplete="username" value={email} readOnly hidden />
      <AccountForm submit={all.account.savePassword} done={all.account.passwordSaved} fields={[
        { name: 'current_password', label: all.labels.currentPassword, type: 'password', autoComplete: 'current-password' },
        { name: 'new_password', label: all.labels.newPassword, type: 'password', autoComplete: 'new-password', hint: all.labels.passwordHint },
      ]} send={async (values) => { await api('POST', '/auth/change-password', values); await queries.invalidateQueries({ queryKey: ['sessions'] }); }} />
    </div>
  );
}

function Devices() {
  const all = useAccountText(), t = all.account, { lang } = useLocale(), queries = useQueryClient();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<Schemas['SessionOut'][]>('GET', '/auth/sessions') });
  const end = useMutation({ mutationFn: (id: number) => api('DELETE', `/auth/sessions/${id}`), onSettled: () => queries.invalidateQueries({ queryKey: ['sessions'] }) });
  const time = new Intl.DateTimeFormat(`${lang}-CA`, { dateStyle: 'medium', timeStyle: 'short', timeZone: COMPANY.timeZone });
  return (
    <>
      <p className="mb-6 max-w-[56ch]">{t.devicesText}</p>
      {end.isError && <p role="alert" className="form-message mb-4" data-bad>{errorText(all, end.error)}</p>}
      <Loaded query={sessions}>{(list) => (
        <ul className="border-b-[1.5px] border-(--ink)/25">
          {list.map((s) => (
            <li key={s.id} className="rule flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-4">
              <div><p className="font-semibold">{s.device || t.unknownDevice}</p><p className="text-base">{t.lastSeen}: {time.format(new Date(s.last_seen_at))}</p></div>
              {s.is_current ? <p className="font-semibold">{t.thisDevice}</p> : <button type="button" className="button line" aria-label={t.endLabel(s.device || t.unknownDevice)} disabled={end.isPending} onClick={() => end.mutate(s.id)}>{t.end}</button>}
            </li>
          ))}
        </ul>
      )}</Loaded>
    </>
  );
}

/** Details, password and devices. The portal and the workspace each put them on a page of their own. */
export function Settings({ me }: { me: Schemas['Me'] }) {
  const t = useAccountText().account;
  return <><Details me={me} /><Part title={t.password}><Password email={me.email} /></Part><Part title={t.devices}><Devices /></Part></>;
}

export function ClientAccount() {
  const t = useAccountText().account, me = useQuery({ queryKey: ['me'], queryFn: () => api<Schemas['Me']>('GET', '/auth/me') });
  return (
    <Page title={t.details}>
      <Loaded query={me}>{(who) => <Settings me={who} />}</Loaded>
    </Page>
  );
}
