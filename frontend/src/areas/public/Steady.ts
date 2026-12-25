import { Component } from 'react';

interface Props { /** What the page is drawn from. When it changes, sections can grow. */ by: unknown; jump: { hash: string; key: string } }

/** The company's data can arrive after the reader has moved on, and the sections above them grow. This keeps what they
    are reading in its place, and leads a jump that is still under way to where its section now is. */
export class Steady extends Component<Props> {
  private jumped = 0;
  getSnapshotBeforeUpdate(before: Props) {
    if (before.jump.key !== this.props.jump.key) this.jumped = this.props.jump.hash ? performance.now() : 0;
    if (before.by === this.props.by || scrollY < 1) return null;
    const middle = innerHeight / 2, part = [...document.querySelectorAll('#content > *')].findLast((x) => x.getBoundingClientRect().top <= middle);
    return part ? { part, top: part.getBoundingClientRect().top } : null;
  }
  componentDidUpdate(_: Props, __: unknown, seen: { part: Element; top: number } | null) {
    if (!seen) return;
    const goal = performance.now() - this.jumped < 1500 && document.getElementById(this.props.jump.hash.slice(1));
    if (goal) goal.scrollIntoView(); else scrollBy({ top: seen.part.getBoundingClientRect().top - seen.top, behavior: 'instant' });
  }
  render() { return null; }
}
