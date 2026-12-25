const POINTS = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 4.7 : 11; return `${(12 + r * Math.cos(a)).toFixed(2)},${(12.9 + r * Math.sin(a)).toFixed(2)}`; }).join(' ');

export const Star = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" className="star" data-on={on || undefined} aria-hidden="true"><polygon points={POINTS} /></svg>;

/** A rating by a client, from one to five. The label says it in words. */
export const Stars = ({ value, label, className = '' }: { value: number; label: string; className?: string }) => (
  <span className={`stars ${className}`} role="img" aria-label={label}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= value} />)}</span>
);
