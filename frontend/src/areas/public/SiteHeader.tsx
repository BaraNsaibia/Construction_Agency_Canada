import { useEffect, useRef, useState, type Ref, type RefObject } from 'react';
import { Link, useLocation } from 'react-router';
import { Logo } from '../../components/Logo.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { useLocale } from '../../i18n/index.tsx';
import { useSignedIn } from '../../api/signed-in.ts';
import { translatePath } from '../../i18n/paths.ts';

export const SECTIONS = ['home', 'about', 'structure', 'services', 'projects', 'building', 'contact'] as const;
type SectionId = (typeof SECTIONS)[number];

/** The section that fills most of the screen. Undefined away from the home page. */
function useActiveSection(row: RefObject<HTMLElement | null>): SectionId | undefined {
  const [active, setActive] = useState<SectionId>();
  const { pathname } = useLocation();
  useEffect(() => {
    let queued = 0;
    const update = () => {
      queued = 0;
      // On smaller screens the sections are in the menu, and measuring the page while it scrolls costs smoothness.
      if (!row.current?.offsetParent) return;
      const line = innerHeight * 0.45;
      let found: SectionId | undefined;
      for (const id of SECTIONS) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) found = id;
      }
      setActive(found);
    };
    const queue = () => { queued ||= requestAnimationFrame(update); };
    queue();
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => { cancelAnimationFrame(queued); removeEventListener('scroll', queue); removeEventListener('resize', queue); };
  }, [pathname, row]);
  return active;
}

export function SiteHeader({ ref }: { ref?: Ref<HTMLElement> }) {
  const { lang, t, to } = useLocale(), { pathname } = useLocation();
  const signedIn = useSignedIn(), login = { to: to(signedIn ? 'portal' : 'login'), children: signedIn ? t.nav.account : t.nav.login };
  const row = useRef<HTMLElement>(null), active = useActiveSection(row), [open, setOpen] = useState(false);
  const other = lang === 'en' ? 'fr' : 'en';
  const section = (id: string) => ({ pathname: to('home'), hash: `#${id}` });
  const switchLink = (className: string) => <Link to={translatePath(pathname, other)} className={className} lang={other} hrefLang={other} title={t.nav.switchLabel}>{t.nav.switchTo}</Link>;

  return (
    <header className="site-header" ref={ref}>
      <a href="#content" className="button sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-30">{t.skip}</a>
      <Logo />
      <nav ref={row} aria-label={t.nav.main} className="mx-auto flex gap-[clamp(14px,1.5vw,26px)] max-xl:hidden">
        {SECTIONS.map((id) => <Link key={id} to={section(id)} aria-current={active === id ? 'true' : undefined}>{t.nav[id]}</Link>)}
      </nav>
      <div className="flex items-center gap-[18px] max-xl:ml-auto">
        {switchLink('tool max-lg:hidden')}
        <Link {...login} className="tool max-lg:hidden" />
        <Link to={section('request')} className="button max-sm:hidden">{t.nav.quote}</Link>
        <button type="button" className="button line xl:hidden" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t.nav.menu}</button>
      </div>
      <Sheet title={t.nav.menu} hideTitle field="ink" full open={open} onOpenChange={setOpen}>
        <nav aria-label={t.nav.main} className="px-(--gutter) pt-4 pb-10" onClick={(e) => { if ((e.target as Element).closest('a')) setOpen(false); }}>
          <ul className="border-b-2">
            {SECTIONS.map((id) => <li key={id} className="rule"><Link to={section(id)} className="display block py-3 text-[clamp(1.75rem,8vw,3rem)]">{t.nav[id]}</Link></li>)}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-5">
            <Link to={section('request')} className="button">{t.nav.quote}</Link>
            <Link {...login} className="text-link" />
            {switchLink('text-link')}
          </div>
        </nav>
      </Sheet>
    </header>
  );
}
