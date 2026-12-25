import { useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.ts';
import { rememberSignIn, useSignedIn } from '../../api/signed-in.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { PageKey } from '../../i18n/paths.ts';
import { AccountForm, type FormField } from './AccountForm.tsx';
import { AuthLayout } from './AuthLayout.tsx';
import { useLinkToken } from './link-token.ts';
import { useAccountText } from './text.ts';

const Aside = ({ children }: { children: ReactNode }) => <div className="rule mt-7 grid justify-items-start gap-3 pt-5">{children}</div>;
const Go = ({ page, children }: { page: PageKey; children: ReactNode }) => <Link to={useLocale().to(page)} className="text-link">{children}</Link>;

function useFields() {
  const l = useAccountText().labels;
  return {
    email: { name: 'email', label: l.email, type: 'email', autoComplete: 'username', maxLength: 254 },
    password: { name: 'password', label: l.password, type: 'password', autoComplete: 'current-password' },
    newPassword: { name: 'password', label: l.newPassword, type: 'password', autoComplete: 'new-password', hint: l.passwordHint },
  } satisfies Record<string, FormField>;
}

export function LoginPage() {
  const t = useAccountText().login, f = useFields(), { to } = useLocale(), navigate = useNavigate();
  const signedIn = useSignedIn(), state = useLocation().state as { note?: 'ended' | 'changed'; from?: string } | null;
  // Back to the page that asked for it, such as the message that an email leads to.
  const next = state?.from ?? to('office');
  if (signedIn) return <Navigate to={next} replace />;
  return (
    <AuthLayout title={t.title} text={t.text}>
      {state?.note && <p className="form-message mb-6" role="status">{t[state.note]}</p>}
      <AccountForm fields={[f.email, f.password]} submit={t.submit} send={async (values) => {
        await api('POST', '/auth/login', values);
        rememberSignIn();
        navigate(next, { replace: true });
      }} />
      <Aside><Go page="forgot">{t.forgot}</Go></Aside>
    </AuthLayout>
  );
}

export function ForgotPage() {
  const t = useAccountText().forgot, f = useFields(), [sent, setSent] = useState(false);
  if (sent) return <AuthLayout key="sent" title={t.sentTitle} text={t.sent}><Go page="login">{t.back}</Go></AuthLayout>;
  return (
    <AuthLayout title={t.title} text={t.text} needsEmail>
      <AccountForm fields={[f.email]} submit={t.submit} send={async (values) => { await api('POST', '/auth/forgot-password', values); setSent(true); }} />
      <Aside><Go page="login">{t.back}</Go></Aside>
    </AuthLayout>
  );
}

export function ResetPage() {
  const all = useAccountText(), t = all.reset, f = useFields(), { to } = useLocale(), navigate = useNavigate(), { token, spend } = useLinkToken();
  if (!token) return <AuthLayout title={all.link.title} text={all.link.text}><Link className="button" to={to('forgot')}>{all.link.again}</Link></AuthLayout>;
  return (
    <AuthLayout title={t.title} text={t.text}>
      <AccountForm fields={[f.newPassword]} submit={t.submit} send={async (values) => {
        await api('POST', '/auth/reset-password', { ...values, token });
        spend();
        navigate(to('login'), { replace: true, state: { note: 'changed' } });
      }} />
      <Aside><Go page="forgot">{all.link.again}</Go></Aside>
    </AuthLayout>
  );
}
