import { useMutation } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.ts';
import { forgetSignIn } from '../../api/signed-in.ts';
import { translatePath } from '../../i18n/paths.ts';
import { Mark } from '../../components/Logo.tsx';
import { useSite } from '../../content/live-site.ts';
import { Session } from '../account/Session.tsx';
import { errorText, useAccountText } from '../account/text.ts';
import { useOffice } from './use-office.ts';

function Header() {
  const { t, site, lang, to } = useOffice(), texts = useAccountText(), { name } = useSite(), navigate = useNavigate(), { pathname, search } = useLocation();
  const other = lang === 'en' ? 'fr' : 'en';
  const signOut = useMutation({ mutationFn: () => api('POST', '/auth/logout'), onSuccess: () => { forgetSignIn(); navigate(to('login'), { replace: true }); } });
  return (
    <header className="office-header">
      <a href="#content" className="button sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-30">{site.skip}</a>
      <Link to={to('office')} className="office-name"><Mark /><span className="max-sm:sr-only">{name}</span></Link>
      <div className="ml-auto flex items-center gap-x-6 max-sm:gap-x-4">
        <Link to={translatePath(pathname, other) + search} className="tool" lang={other} hrefLang={other} title={site.nav.switchLabel}>{site.nav.switchTo}</Link>
        <Link to={to('password')} className="tool">{texts.account.password}</Link>
        <button type="button" className="tool" disabled={signOut.isPending} onClick={() => signOut.mutate()}>{t.signOut}</button>
      </div>
      {signOut.isError && <p role="alert" className="form-message basis-full" data-bad>{errorText(texts, signOut.error)}</p>}
    </header>
  );
}

/** What people have sent, and nothing else. */
export const Office = () => <Session>{() => <div className="office field" data-field="white"><Header /><Outlet /></div>}</Session>;
