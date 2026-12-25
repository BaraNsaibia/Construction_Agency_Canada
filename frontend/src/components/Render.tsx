import type { ImgHTMLAttributes } from 'react';
import { media } from '../media.ts';

/** One of our own renders. All share one size, so space is reserved before they load. */
export function Render({ name, alt, ...rest }: { name: string; alt: string } & ImgHTMLAttributes<HTMLImageElement>) {
  return <img src={media(`renders/${name}.webp`)} width={1600} height={1120} alt={alt} loading="lazy" decoding="async" {...rest} />;
}
