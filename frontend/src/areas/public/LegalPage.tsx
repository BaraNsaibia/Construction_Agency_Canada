import { useSite } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';
import { PageShell } from './PageShell.tsx';
import { usePage } from './use-page.ts';

export function LegalPage({ page }: { page: 'privacy' | 'legal' }) {
  const text = useLocale().t[page], { company } = useSite();
  // A company that has entered its own details is the publisher. The rest of that section is still to be written.
  const own = page === 'legal' && company && !company.is_demonstration ? `${company.name}, ${company.address}, ${company.email}, ${company.phone}` : null;
  usePage(text.title);
  return (
    <PageShell field="paper">
      <article className="field" data-field="paper">
        <div className="wrap pt-36 pb-28">
          <h1 className="title-2">{text.title}</h1>
          <p className="mt-6 max-w-[60ch] font-semibold">{text.draft}</p>
          <div className="mt-14 max-w-[70rem]">
            {text.sections.map((s, i) => (
              <section key={s.title} className="rule grid gap-x-12 gap-y-3 py-8 lg:grid-cols-[1fr_2fr]">
                <h2 className="!text-[1.5rem] !leading-tight !tracking-normal">{s.title}</h2><p className="max-w-[64ch]">{i === 0 && own ? own : s.text}</p>
              </section>
            ))}
          </div>
        </div>
      </article>
    </PageShell>
  );
}
