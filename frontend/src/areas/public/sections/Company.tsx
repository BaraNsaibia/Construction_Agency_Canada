import { Sheet } from '../../../components/Sheet.tsx';
import { useSite } from '../../../content/live-site.ts';
import { useLocale } from '../../../i18n/index.tsx';

/** Only what the company has entered about itself. */
export function Figures() {
  const { t, lang } = useLocale(), { company } = useSite();
  if (!company?.figures.length) return null;
  return (
    <>
      <dl className="figures" aria-label={t.company.statsTitle}>
        {company.figures.map((s) => <div key={s.label_en}><dt>{s[`label_${lang}`]}</dt><dd className="display">{s[`value_${lang}`]}</dd></div>)}
      </dl>
      {company.is_demonstration && <p className="figures-note">{t.sample.figures}</p>}
    </>
  );
}

/** The longer story of the company, for those who ask for it. */
export function CompanySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLocale(), c = t.company, { named } = useSite();
  return (
    <Sheet title={c.title} field="paper" open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <div className="grid gap-8 px-(--gutter) pt-6 pb-12">
        <div className="grid gap-4 text-xl">{c.intro.map((p) => <p key={p}>{named(p)}</p>)}</div>
        <div className="-mt-4"><Figures /></div>
        {[c.mission, c.vision].map((x) => <div key={x.title} className="rule-strong pt-3"><h3 className="text-xl">{x.title}</h3><p className="mt-2">{x.text}</p></div>)}
        <div><h3 className="text-xl">{c.valuesTitle}</h3><dl className="mt-3">{c.values.map((v) => <div key={v.name} className="rule py-2.5"><dt className="font-bold">{v.name}</dt><dd>{v.text}</dd></div>)}</dl></div>
        <div><h3 className="text-xl">{c.teamTitle}</h3><p className="mt-1">{c.teamText}</p><dl className="mt-3">{c.team.map((m) => <div key={m.role} className="rule py-2.5"><dt className="font-bold">{m.role}</dt><dd>{m.text}</dd></div>)}</dl></div>
      </div>
    </Sheet>
  );
}
