import type { ReactNode } from 'react';
import { media } from '../../media.ts';
import { PageShell } from '../public/PageShell.tsx';
import { usePage } from '../public/use-page.ts';
import { useAccountText } from './text.ts';

/** The form on paper, the house still a drawing beside it. */
export function AuthLayout({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  usePage(title);
  return (
    <PageShell field="paper">
      <div className="field grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" data-field="paper">
        <section className="wrap flex min-h-[88vh] flex-col justify-center pt-32 pb-20 lg:pr-16">
          <h1 className="title-3">{title}</h1>
          <p className="mt-4 mb-9 max-w-[44ch]">{text}</p>
          <div className="w-full max-w-[30rem]">{children}</div>
        </section>
        <div className="field relative overflow-hidden max-lg:hidden" data-field="blueprint">
          <img className="absolute inset-0 size-full object-cover" src={media('renders/orchard-drawing.webp')} alt={useAccountText().drawing} />
        </div>
      </div>
    </PageShell>
  );
}
