import { useEffect } from 'react';
import { forgetSite } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';

/** Shown when a page breaks or its code cannot be loaded. It stands alone, so that whatever broke cannot break it too. */
export function ProblemPage() {
  const { t, to, lang } = useLocale(), text = t.problem;
  useEffect(() => { forgetSite(); document.documentElement.lang = `${lang}-CA`; document.title = text.title; }, [lang, text]);
  return (
    <main className="field flex min-h-screen items-center" data-field="stone">
      <div className="wrap w-full py-16">
        <h1 className="title-2 max-w-[16ch]">{text.title}</h1>
        <p className="mt-7 max-w-[48ch] text-xl">{text.text}</p>
        <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-5">
          <button type="button" className="button" onClick={() => location.reload()}>{text.again}</button>
          <a className="text-link" href={to('home')}>{t.notFound.back}</a>
        </div>
      </div>
    </main>
  );
}
