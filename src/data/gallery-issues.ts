import covers from './gallery-covers.json';
import type { GalleryCategory } from './gallery-categories';

/**
 * Each gallery as an issue of a magazine (2026-12-17): its place, its title
 * and its one line. Read by the covers on /gallery (GalleryCovers.tsx) and by
 * each gallery's own page, which opens on the same cover.
 *
 * The cover photographs are src/data/gallery-covers.json, written by
 * `npm run wall-photos` from COVER_PHOTOS in scripts/build-wall-photos.mjs.
 */
export interface Cover {
  category: GalleryCategory;
  src: string;
  ratio: number;
  width: number;
  focus: string;
  tint: string;
}

export const GALLERIES: { key: GalleryCategory; title: string; line: string }[] = [
  { key: 'weddings', title: 'Weddings', line: 'The whole day, from the first look to the last dance.' },
  { key: 'portraits', title: 'Portraits', line: 'One person, one place, an afternoon.' },
  { key: 'maternity', title: 'Maternity', line: 'The months before, by the sea and in the studio.' },
  { key: 'family', title: 'Family', line: 'Everyone together, and the small moments in between.' },
  { key: 'proposals', title: 'Proposals', line: 'The question, the answer, and the first photographs as an engaged couple.' },
  { key: 'aerial', title: 'Aerial', line: 'Sessions and celebrations photographed from above.' },
];

export const coverOf = (key: GalleryCategory): Cover | null => (covers as Cover[]).find((c) => c.category === key) ?? null;

/** "01" for the first issue. */
export const issueNo = (key: GalleryCategory) => String(GALLERIES.findIndex((g) => g.key === key) + 1).padStart(2, '0');
