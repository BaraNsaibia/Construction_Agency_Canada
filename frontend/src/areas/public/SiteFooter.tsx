import { Link } from 'react-router';
import { Logo } from '../../components/Logo.tsx';
import { NoEmail } from '../../components/NoEmail.tsx';
import { useSite } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';
import { SECTIONS } from './SiteHeader.tsx';

const row = 'flex flex-wrap items-center gap-x-6 gap-y-1 pointer-coarse:gap-y-0';
const item = 'inline-block py-1 pointer-coarse:py-2 hover:underline underline-offset-4 decoration-2';

export function SiteFooter() {
  const { t, to } = useLocale(), { company } = useSite();
  return (
    <footer className="panel field text-base" data-field="ink">
      <div className="wrap grid gap-4 py-8 max-lg:gap-3 max-lg:py-6">
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
          <Logo />
          <ul className={row}>{SECTIONS.map((id) => <li key={id}><Link className={item} to={{ pathname: to('home'), hash: `#${id}` }}>{t.nav[id]}</Link></li>)}</ul>
        </div>
        <div className="rule flex flex-wrap items-start justify-between gap-x-10 gap-y-2 pt-3">
          <div>
            <p>{t.footer.about}</p>
            {company?.is_demonstration && <><p>{t.sample.site}</p><NoEmail /></>}
          </div>
          <ul className={row}>
            {company?.social_links.map((s) => <li key={s.url}><a className={item} href={s.url}>{s.name}</a></li>)}
            <li><Link className={item} to={to('privacy')}>{t.footer.privacy}</Link></li>
            <li><Link className={item} to={to('legal')}>{t.footer.terms}</Link></li>
            <li><Link className={item} to={to('login')} rel="nofollow">{t.footer.office}</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
