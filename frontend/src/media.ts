declare const __MEDIA__: string;

/** Address of a film, picture, model or texture. Its version changes with the files, so nobody sees old ones beside new ones. */
export const media = (path: string) => `/${path}?v=${__MEDIA__}`;
