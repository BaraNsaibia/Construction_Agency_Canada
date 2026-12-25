import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '../../components/Logo.tsx';
import { NoEmail } from '../../components/NoEmail.tsx';
import { useSite } from '../../content/live-site.ts';
import { useSignedIn } from '../../api/signed-in.ts';
import { useLocale } from '../../i18n/index.tsx';
import { SECTIONS } from './SiteHeader.tsx';

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="rule-strong pt-4"><h2 className="mb-3 !text-[1.125rem] !tracking-normal">{title}</h2><ul className="grid gap-1 pointer-coarse:gap-0">{children}</ul></div>
);
const item = 'inline-block py-1 pointer-coarse:py-2.5 hover:underline underline-offset-4 decoration-2';

export function SiteFooter() {
  const { t, to } = useLocale(), { company, services } = useSite(), signedIn = useSignedIn();
  const section = (id: string) => ({ pathname: to('home'), hash: `#${id}` });
  return (
    <footer className="panel field" data-field="ink">
      <div className="wrap grid gap-x-10 gap-y-12 pt-20 pb-10 sm:grid-cols-2 xl:grid-cols-[1.5fr_1.2fr_1fr_1.1fr]">
        <div>
          <Logo />
          <p className="mt-5 max-w-[34ch]">{t.footer.about}</p>
          {!!company?.social_links.length && <ul className="mt-5 flex flex-wrap gap-x-5">{company.social_links.map((s) => <li key={s.url}><a className="text-link" href={s.url}>{s.name}</a></li>)}</ul>}
        </div>
        <Group title={t.footer.services}>{services.map((s) => <li key={s.code}><Link className={item} to={{ pathname: to('home'), search: `?service=${s.code}`, hash: '#services' }}>{s.name}</Link></li>)}</Group>
        <Group title={t.footer.site}>{SECTIONS.map((id) => <li key={id}><Link className={item} to={section(id)}>{t.nav[id]}</Link></li>)}<li><Link className={item} to={to(signedIn ? 'account' : 'login')}>{signedIn ? t.nav.account : t.nav.login}</Link></li></Group>
        <Group title={t.footer.contact}>
          {company ? <>
            <li><a className={item} href={`mailto:${company.email}`}>{company.email}</a></li>
            <li><a className={item} href={`tel:${company.phone.replace(/[^+\d]/g, '')}`}>{company.phone}</a></li>
            <li className="max-w-[24ch] py-1">{company.address}</li>
          </> : <li><Link className={item} to={section('request')}>{t.nav.quote}</Link></li>}
        </Group>
        <div className="rule flex flex-wrap gap-x-8 gap-y-2 pt-5 text-base sm:col-span-full sm:justify-end">
          {company?.is_demonstration && <div className="w-full sm:mr-auto sm:w-auto"><p>{t.sample.site}</p><NoEmail /></div>}
          <Link className="text-link pointer-coarse:py-2" to={to('privacy')}>{t.footer.privacy}</Link>
          <Link className="text-link pointer-coarse:py-2" to={to('legal')}>{t.footer.terms}</Link>
        </div>
      </div>
    </footer>
  );
}
