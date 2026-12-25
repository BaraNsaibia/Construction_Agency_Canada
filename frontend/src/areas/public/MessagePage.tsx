import { Link } from 'react-router';
import { useLocale } from '../../i18n/index.tsx';
import { PageShell } from './PageShell.tsx';
import { usePage } from './use-page.ts';

export function MessagePage() {
  const { t, to } = useLocale(), text = t.notFound;
  usePage(text.title);
  return (
    <PageShell field="stone">
      <section className="field flex min-h-[70svh] items-center" data-field="stone">
        <div className="wrap w-full pt-28 pb-14">
          <h1 className="title-2 max-w-[14ch]">{text.title}</h1>
          <p className="mt-7 max-w-[48ch] text-xl">{text.text}</p>
          <Link className="button mt-9" to={to('home')}>{text.back}</Link>
        </div>
      </section>
    </PageShell>
  );
}
