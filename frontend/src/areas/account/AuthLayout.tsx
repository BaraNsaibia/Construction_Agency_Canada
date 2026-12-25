import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useSite } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';
import { media } from '../../media.ts';
import { PageShell } from '../public/PageShell.tsx';
import { usePage } from '../public/use-page.ts';
import { useAccountText } from './text.ts';

/** The form on paper, the house still a drawing beside it. */
export function AuthLayout({ title, text, children, needsEmail }: { title: string; text: string; children: ReactNode; /** Useless without the message it sends. */ needsEmail?: boolean }) {
  const t = useAccountText(), { to } = useLocale(), closed = !useSite().sendsEmail && needsEmail;
  usePage(title);
  return (
    <PageShell field="paper">
      <div className="field grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" data-field="paper">
        <section className="wrap flex min-h-[74svh] flex-col justify-center pt-24 pb-12 max-lg:min-h-0 lg:pr-16">
          <h1 className="title-3">{title}</h1>
          <p className="mt-3 mb-7 max-w-[44ch]">{closed ? t.errors.NO_EMAIL : text}</p>
          <div className="w-full max-w-[30rem]">{closed ? <Link className="button" to={to('login')}>{t.forgot.back}</Link> : children}</div>
        </section>
        <div className="field relative overflow-hidden max-lg:hidden" data-field="blueprint">
          <img className="absolute inset-0 size-full object-cover" src={media('renders/orchard-drawing.webp')} alt={t.drawing} />
        </div>
      </div>
    </PageShell>
  );
}
