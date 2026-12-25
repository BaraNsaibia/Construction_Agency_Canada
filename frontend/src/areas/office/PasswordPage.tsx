import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { AccountForm } from '../account/AccountForm.tsx';
import { useAccountText } from '../account/text.ts';
import { usePage } from '../public/use-page.ts';
import { useOffice } from './use-office.ts';

export function PasswordPage() {
  const all = useAccountText(), { t, to } = useOffice(), me = useQuery({ queryKey: ['me'], queryFn: () => api<Schemas['Me']>('GET', '/auth/me') }).data;
  usePage(all.account.password);
  return (
    <main id="content" tabIndex={-1} className="wrap py-8 outline-none">
      <Link className="text-link" to={to('office')}>{t.back}</Link>
      <h1 className="title-3 mt-5">{all.account.password}</h1>
      <p className="mt-2 mb-7">{me?.email}</p>
      <div className="max-w-[30rem]">
        {/* Tells password managers which account this belongs to. */}
        <input type="text" autoComplete="username" value={me?.email ?? ''} readOnly hidden />
        <AccountForm submit={all.account.savePassword} done={all.account.passwordSaved} fields={[
          { name: 'current_password', label: all.labels.currentPassword, type: 'password', autoComplete: 'current-password' },
          { name: 'new_password', label: all.labels.newPassword, type: 'password', autoComplete: 'new-password', hint: all.labels.passwordHint },
        ]} send={(values) => api('POST', '/auth/change-password', values)} />
      </div>
    </main>
  );
}
