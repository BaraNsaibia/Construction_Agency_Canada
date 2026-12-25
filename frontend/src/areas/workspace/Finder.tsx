import * as Dialog from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Icon } from '../../components/Icon.tsx';
import type { PageKey } from '../../i18n/paths.ts';
import { Book } from './Appointments.tsx';
import { useInvite } from './Employees.tsx';
import { FormPanel, Lookup, ofProject } from './fields.tsx';
import { Panel } from './kit.tsx';
import { useNewProject } from './Projects.tsx';
import { useNewTask } from './TaskPage.tsx';
import { useOffice } from './use-office.ts';

type New = 'project' | 'visit' | 'task' | 'colleague';
interface Option { key: string; name: string; detail?: string; go: () => void }
const PAGE = { project: ['officeProject', 'officeProjects'], client: ['officeClient', 'officeClients'], request: ['officeRequest', 'officeRequests'], quotation: ['officeQuotation', 'officeQuotations'], task: ['officeTask', 'officeTasks'], complaint: ['officeRemark', 'officeRemarks'], employee: ['officeEmployee', 'officeEmployees'] } as const satisfies Record<Schemas['Hit']['kind'], [PageKey, PageKey]>;
/** Accents and capitals do not matter when somebody types in a hurry. */
const plain = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const NewProject = ({ onClose }: { onClose: () => void }) => <FormPanel spec={useNewProject()} open onClose={onClose} />;
const Colleague = ({ onClose }: { onClose: () => void }) => <FormPanel spec={useInvite()} open onClose={onClose} />;
const OfProject = ({ project, onClose }: { project: string; onClose: () => void }) => <FormPanel spec={useNewTask(project)} open onClose={onClose} />;
function NewTask({ onClose }: { onClose: () => void }) {
  const { t } = useOffice(), [project, setProject] = useState<string | null>(null);
  return project ? <OfProject project={project} onClose={onClose} /> : <Panel title={t.task.new} open onClose={onClose}><Lookup label={t.task.project} path="/projects" map={ofProject} chosen={null} onChoose={(x) => setProject(x?.value ?? null)} /></Panel>;
}
function Visit({ onClose }: { onClose: () => void }) {
  const { t, to } = useOffice(), navigate = useNavigate();
  return <Panel title={t.appointment.bookTitle} open onClose={onClose}><Book onDone={(reference) => { onClose(); navigate(`${to('officeAppointments')}?open=${reference}`); }} /></Panel>;
}
const FORMS = { project: NewProject, visit: Visit, task: NewTask, colleague: Colleague };

function Box({ pages, onNew, onClose }: { pages: { name: string; to: string }[]; onNew: (what: New) => void; onClose: () => void }) {
  const { t, to, admin, manager } = useOffice(), n = t.find, id = useId(), navigate = useNavigate();
  const [text, setText] = useState(''), [asked, setAsked] = useState(''), [at, setAt] = useState(0), [hurry, setHurry] = useState(false), words = text.trim();
  useEffect(() => { const wait = window.setTimeout(() => setAsked(words), 160); return () => clearTimeout(wait); }, [words]);
  const found = useQuery({ queryKey: ['/search', asked], queryFn: () => api<Schemas['Hit'][]>('GET', `/search?q=${encodeURIComponent(asked)}`), enabled: asked.length > 1, placeholderData: keepPreviousData });
  const waits = words.length > 1 && (asked !== words || found.isPlaceholderData || found.isPending) && !found.isError;
  const open = (address: string) => () => { onClose(); navigate(address); }, fits = (name: string) => plain(name).includes(plain(words));
  const news: [New, string, boolean][] = [['project', t.project.new, admin], ['visit', t.appointment.book, admin], ['task', t.task.new, manager], ['colleague', t.employee.invite, admin]];
  const groups = [
    { name: n.create, items: news.filter(([, name, may]) => may && fits(name)).map(([what, name]): Option => ({ key: what, name, go: () => onNew(what) })) },
    { name: n.pages, items: pages.filter((p) => fits(p.name)).map((p): Option => ({ key: p.to, name: p.name, go: open(p.to) })) },
    ...(words.length > 1 ? (Object.keys(PAGE) as Schemas['Hit']['kind'][]).map((kind) => ({ name: t.nav[PAGE[kind][1]], items: (found.data ?? []).filter((h) => h.kind === kind).map((h): Option => ({ key: h.kind + h.key, name: h.title, detail: h.detail, go: open(to(PAGE[h.kind][0], h.key)) })) })) : []),
  ].filter((g) => g.items.length);
  const all = groups.flatMap((g) => g.items), chosen = all[Math.min(at, all.length - 1)];
  // Enter pressed before the answer has come: it counts as soon as it is there.
  useEffect(() => { if (hurry && !waits) { setHurry(false); chosen?.go(); } }, [hurry, waits, chosen]);
  useEffect(() => { document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at, id]);
  let place = -1;
  return (
    <>
      <div className="finder-field">
        <Icon name="search" />
        <input type="text" role="combobox" autoFocus autoComplete="off" spellCheck={false} maxLength={100} aria-label={n.label} aria-expanded aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={chosen ? `${id}-${all.indexOf(chosen)}` : undefined} placeholder={n.hint} value={text}
          onChange={(e) => { setText(e.target.value); setAt(0); setHurry(false); }}
          onKeyDown={(e) => {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && all.length) { e.preventDefault(); setAt((Math.min(at, all.length - 1) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length); }
            if (e.key === 'Enter') { e.preventDefault(); if (waits) setHurry(true); else chosen?.go(); }
          }} />
        <Dialog.Close className="tool">{t.common.close}</Dialog.Close>
      </div>
      <div className="finder-list" id={`${id}-list`} role="listbox" aria-label={n.label} aria-busy={waits || undefined}>
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name}>
            <p className="quiet small" aria-hidden="true">{g.name}</p>
            {g.items.map((x) => { const i = ++place; return <div key={x.key} id={`${id}-${i}`} role="option" aria-selected={x === chosen} onPointerMove={() => setAt(i)} onClick={x.go}><b>{x.name}</b>{x.detail && <span className="quiet small">{x.detail}</span>}</div>; })}
          </div>
        ))}
      </div>
      {!all.length && <p className="finder-none quiet" role="status">{waits ? `${t.common.loading}…` : found.isError ? n.failed : t.common.noMatch}</p>}
    </>
  );
}

/** One place to find a record, open a page or start something new. Ctrl K opens it from anywhere. */
export function Finder({ pages }: { pages: { name: string; to: string }[] }) {
  const { t } = useOffice(), [open, setOpen] = useState(false), [making, setMaking] = useState<New | null>(null), Making = making && FORMS[making];
  useEffect(() => {
    const press = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);
  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger className="finder-button" aria-keyshortcuts="Control+K"><Icon name="search" size={20} /><span>{t.find.label}</span><kbd aria-hidden="true">Ctrl K</kbd></Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="sheet-overlay" />
          <Dialog.Content className="finder office field" data-field="white" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">{t.find.label}</Dialog.Title>
            <Box pages={pages} onClose={() => setOpen(false)} onNew={(what) => { setOpen(false); setMaking(what); }} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {Making && <Making onClose={() => setMaking(null)} />}
    </>
  );
}
