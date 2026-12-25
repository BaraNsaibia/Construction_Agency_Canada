import { Fragment, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { blocks, type Inline } from './markdown.ts';
import { useAssistant } from './surface.tsx';

export function Prose({ text }: { text: string }) {
  const { to, side, pageOf } = useAssistant(), parsed = useMemo(() => blocks(text), [text]);
  const show = (parts: Inline[]): ReactNode => parts.map((part, i) => {
    if (typeof part === 'string') return <Fragment key={i}>{part}</Fragment>;
    if ('bold' in part) return <strong key={i}>{show(part.bold)}</strong>;
    if ('task' in part) return side === 'office' ? <Link key={i} to={to('officeTask', part.task)}>{part.text}</Link> : <Fragment key={i}>{part.text}</Fragment>;
    const page = pageOf(part.reference);
    return page ? <Link key={i} to={page} className="nowrap">{part.reference}</Link> : <Fragment key={i}>{part.reference}</Fragment>;
  });
  return (
    <div className="prose">
      {parsed.map((block, i) => {
        if (block.kind === 'text') return <p key={i}>{block.lines.map((line, n) => <Fragment key={n}>{n > 0 && <br />}{show(line)}</Fragment>)}</p>;
        const List = block.numbered ? 'ol' : 'ul';
        return <List key={i}>{block.items.map((item, n) => <li key={n}>{show(item)}</li>)}</List>;
      })}
    </div>
  );
}
