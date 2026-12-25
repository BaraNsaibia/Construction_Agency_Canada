import { useSite } from '../../../content/live-site.ts';
import { useLocale } from '../../../i18n/index.tsx';

export function Company() {
  const { t, lang } = useLocale(), c = t.company, { company, named } = useSite();
  return (
    <div className="panel field" data-field="blueprint">
      <div className="wrap pt-32 pb-28 max-lg:pt-24 max-lg:pb-16">
        <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[1.15fr_1fr]">
          <h2 className="title-2 rise">{c.title}</h2>
          <div className="grid content-end gap-5 text-xl">{c.intro.map((p) => <p key={p}>{named(p)}</p>)}</div>
        </div>

        <div className="mt-24 grid gap-x-16 gap-y-10 max-lg:mt-14 lg:grid-cols-2">
          {[c.mission, c.vision].map((x) => (
            <div key={x.title} className="rule-strong pt-4"><h3 className="text-xl">{x.title}</h3><p className="title-3 mt-4 !leading-[1.15] font-[560] [font-stretch:108%]">{x.text}</p></div>
          ))}
        </div>

        <div className="mt-24 grid gap-x-16 gap-y-16 max-lg:mt-14 max-lg:gap-y-12 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <h3 className="title-3">{c.valuesTitle}</h3>
            <dl className="mt-7">{c.values.map((v) => <div key={v.name} className="rule py-4"><dt className="font-bold">{v.name}</dt><dd>{v.text}</dd></div>)}</dl>
          </div>
          <div>
            <h3 className="title-3">{c.teamTitle}</h3>
            <p className="mt-3">{c.teamText}</p>
            <dl className="mt-7">{c.team.map((m) => <div key={m.role} className="rule grid gap-x-8 py-4 sm:grid-cols-2"><dt className="font-bold">{m.role}</dt><dd>{m.text}</dd></div>)}</dl>
          </div>
        </div>

        {/* Only what the company has entered about itself. */}
        {!!company?.figures.length && <>
          <h3 className="mt-24 text-xl max-lg:mt-14">{c.statsTitle}</h3>
          <dl className="rule-strong mt-4 grid gap-x-10 gap-y-8 pt-6 grid-cols-2 xl:grid-cols-4">
            {company.figures.map((s) => <div key={s.label_en} className="flex flex-col-reverse justify-end"><dt>{s[`label_${lang}`]}</dt><dd className="display text-[clamp(2rem,4.5vw,5rem)] whitespace-nowrap">{s[`value_${lang}`]}</dd></div>)}
          </dl>
          {company.is_demonstration && <p className="sample mt-8">{t.sample.figures}</p>}
        </>}
      </div>
    </div>
  );
}
