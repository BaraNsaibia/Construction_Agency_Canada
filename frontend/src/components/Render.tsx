import type { ImgHTMLAttributes } from 'react';
import { media } from '../media.ts';

/** One of our own renders. All share one size, so space is reserved before they load. */
export function Render({ name, alt, ...rest }: { name: string; alt: string } & ImgHTMLAttributes<HTMLImageElement>) {
  return <img srcSet={`${media(`renders/${name}-small.webp`)} 1200w, ${media(`renders/${name}.webp`)} 1600w`} sizes="(width < 56.25rem) 100vw, 60vw" src={media(`renders/${name}.webp`)} width={1600} height={1120} alt={alt} loading="lazy" decoding="async" {...rest} />;
}
