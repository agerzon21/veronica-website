import soft from '../data/soft-photos.json';

const SOFT = soft as Record<string, string | undefined>;

/**
 * The blurred stand-in for a page's opening photograph, as a background for the
 * <img> itself: a slow phone sees soft colour in the right places instead of an
 * empty box. Built by scripts/build-wall-photos.mjs and shipped in the code.
 */
export const softPhoto = (path: string | undefined) => {
  const image = path && SOFT[path];
  return image ? `url(${image})` : undefined;
};
