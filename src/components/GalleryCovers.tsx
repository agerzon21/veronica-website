import { Box, Text, VisuallyHidden } from '@chakra-ui/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import covers from '../data/gallery-covers.json';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';
import { CONTOUR_H, CONTOUR_W, contourPath } from '../utils/contours';
import { gridSrcSet } from '../utils/gridSrcSet';
import { prefersReducedMotion, scrollBehavior } from '../utils/motion';
import { SITE_HEADER_H } from './siteHeader';

/**
 * The front page of the portfolio: each gallery as a magazine cover, its name
 * set across the top like a masthead.
 *
 * ON A COMPUTER the six covers stand side by side and scrolling down slides
 * them along, the one in the middle a step forward. A rail of the six names,
 * two arrows and a hint say that scrolling moves them sideways; the arrow keys
 * and a sideways swipe on a trackpad move them too. Pointing at the middle
 * cover peels its bottom corner back onto the first photograph inside, and
 * clicking it turns the page right off before the gallery opens.
 *
 * ON A PHONE each cover fills the screen. Scrolling closes a camera iris on one
 * and opens it on the next, and the dial at the bottom, a lens ring with the
 * galleries on it, can be turned with a finger or tapped to jump. A cover
 * lifts its corner a moment after you arrive on it, to say that it opens;
 * pressing it peels the corner back, and letting go opens the gallery.
 *
 * The covers are src/data/gallery-covers.json (`npm run wall-photos`, from
 * COVER_PHOTOS in scripts/build-wall-photos.mjs). How many photographs each
 * gallery holds, and the photograph under the peel, come from
 * /api/gallery/summary, so they follow what Vero publishes.
 */

interface Cover {
  category: GalleryCategory;
  src: string;
  ratio: number;
  width: number;
  focus: string;
  tint: string;
}

interface Inside {
  slug: string;
  url: string;
  width: number | null;
  height: number | null;
}

type Summary = Partial<Record<GalleryCategory, { count: number; first: Inside[] }>>;

/** The order of the covers, and what each one says. */
const GALLERIES: { key: GalleryCategory; title: string; line: string }[] = [
  { key: 'weddings', title: 'Weddings', line: 'The whole day, from the first look to the last dance.' },
  { key: 'portraits', title: 'Portraits', line: 'One person, one place, an afternoon.' },
  { key: 'maternity', title: 'Maternity', line: 'The months before, by the sea and in the studio.' },
  { key: 'family', title: 'Family', line: 'Everyone together, and the small moments in between.' },
  { key: 'proposals', title: 'Proposals', line: 'The question, the answer, and the first photographs as an engaged couple.' },
  { key: 'aerial', title: 'Aerial', line: 'Sessions and celebrations photographed from above.' },
];
const N = GALLERIES.length;
/** The dial's marks: one f-stop per gallery. */
const STOPS = ['1.4', '2', '2.8', '4', '5.6', '8'];
const GOLD = '#c9a96e';
const GOLD_PALE = '#e6cf9f';
const CREAM = '#f4f0e9';
const DARK = '#1c1916';
/** The phone's dial, under the cover. */
const DIAL_H = 74;

const pad = (n: number) => String(n).padStart(2, '0');
const coverOf = (key: GalleryCategory) => (covers as Cover[]).find((c) => c.category === key) ?? null;
const isOpen = (key: GalleryCategory) => !GALLERY_COMING_SOON.includes(key) && coverOf(key) !== null;

/** The photograph under the peel: the gallery's first that is not its cover. */
const insideOf = (key: GalleryCategory, summary: Summary | null): Inside | null => {
  const cover = coverOf(key);
  const first = summary?.[key]?.first ?? [];
  return first.find((p) => cover === null || !cover.src.endsWith(`/${p.slug}.webp`)) ?? null;
};

// One request for the whole page, shared by every cover and kept for the visit.
let summaryRequest: Promise<Summary | null> | null = null;
const loadSummary = () =>
  (summaryRequest ??= fetch('/api/gallery/summary')
    .then((r) => r.json())
    .then((d) => (d && d.success ? (d.galleries as Summary) : null))
    .catch(() => {
      summaryRequest = null;
      return null;
    }));

const useSummary = () => {
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => {
    let alive = true;
    loadSummary().then((s) => alive && setSummary(s));
    return () => {
      alive = false;
    };
  }, []);
  return summary;
};

/** A computer or a phone: the two are different pages, swapped as the window crosses 768px. */
const WIDE = '(min-width: 48em)';
const useWide = () => {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
};

/**
 * How wide a photograph is really painted in a box it covers, for its sizes.
 * Capped on 3x phones at one and a half times, as in the old tiles: asking at
 * 3x pulls full originals, and decoding several of those is where iOS quietly
 * stops drawing images at all.
 */
const sizesFor = (ratio: number, box: { w: number; h: number }) => {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const cap = dpr > 2 ? 1.5 / dpr : 1;
  return `${Math.ceil(Math.max(box.w, box.h * ratio) * cap)}px`;
};

/** Measured before the first paint, in steps of 100px, so a resize does not ask again for every pixel. */
const useBox = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const next = { w: Math.ceil(r.width / 100) * 100, h: Math.ceil(r.height / 100) * 100 };
      setBox((was) => (was && was.w === next.w && was.h === next.h ? was : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
};

/** The phone's way in: a round seal, like a sticker on a magazine cover, its words turning slowly round an arrow. */
const Seal = ({ id, count, soon }: { id: string; count: number | null; soon: boolean }) => {
  const words = soon
    ? 'Coming soon · Coming soon · '
    : count
      ? `Open the gallery · ${count} photographs · `
      : 'Open the gallery · Open the gallery · ';
  return (
    <svg className="gc-seal" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <path id={id} d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
      </defs>
      <circle cx="60" cy="60" r="58" fill="rgba(20,16,12,.5)" stroke="rgba(230,207,159,.95)" strokeWidth="1" />
      <circle cx="60" cy="60" r="33" fill="none" stroke="rgba(230,207,159,.6)" strokeWidth=".7" />
      <g className="gc-spin">
        <text fontSize="9" fill="#fff" className="gc-seal-words">
          <textPath href={`#${id}`} textLength="282" lengthAdjust="spacing">
            {words}
          </textPath>
        </text>
      </g>
      {!soon && (
        <>
          <text x="60" y="58" textAnchor="middle" fontSize="15" fill="#fff" className="gc-seal-open">
            Open
          </text>
          <path d="M50 68 H70 M65 63.5 L70 68 L65 72.5" fill="none" stroke={GOLD_PALE} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
};

/** Turns the page off a cover, then opens its gallery. */
const useOpen = () => {
  const navigate = useNavigate();
  return useCallback(
    (el: HTMLElement, key: GalleryCategory) => {
      if (prefersReducedMotion()) return navigate(`/gallery/${key}`);
      el.classList.add('gc-turning');
      el.style.setProperty('--f', `${(el.offsetWidth + el.offsetHeight) * 1.05}px`);
      window.setTimeout(() => navigate(`/gallery/${key}`), 620);
    },
    [navigate],
  );
};

interface CoverProps {
  index: number;
  summary: Summary | null;
  box: { w: number; h: number } | null;
  eager: boolean;
  phone: boolean;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  coverRef?: (el: HTMLElement | null) => void;
  pointer?: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: () => void;
  };
}

const CoverCard = ({ index, summary, box, eager, phone, onClick, coverRef, pointer }: CoverProps) => {
  const g = GALLERIES[index];
  const cover = coverOf(g.key);
  const open = isOpen(g.key);
  const inside = open ? insideOf(g.key, summary) : null;
  const count = summary?.[g.key]?.count ?? null;
  const mast = `min(16cqw, ${(118 / g.title.length).toFixed(2)}cqw)`;
  const body = (
    <>
      {inside && box && (
        <div className="gc-under">
          <img
            src={inside.url}
            srcSet={gridSrcSet(inside.url, inside.width)}
            sizes={sizesFor(inside.width && inside.height ? inside.width / inside.height : 1.5, box)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
          />
          <span className="gc-peek">Open &rarr;</span>
        </div>
      )}
      <div className="gc-page" style={{ background: cover?.tint ?? '#2b2520' }}>
        {cover && box ? (
          <img
            src={cover.src}
            srcSet={gridSrcSet(cover.src, cover.width)}
            sizes={sizesFor(cover.ratio, box)}
            alt=""
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            style={{ objectPosition: cover.focus }}
          />
        ) : (
          !cover && (
            <svg className="gc-aerial" viewBox={`0 0 ${CONTOUR_W} ${CONTOUR_H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <path d={contourPath()} fill="none" stroke="rgba(201, 169, 110, 0.55)" strokeWidth="1.1" />
            </svg>
          )
        )}
        <div className="gc-mast" style={{ fontSize: mast }}>
          {g.title}
        </div>
        <div className="gc-issue" style={{ top: `calc(${phone ? '3.5%' : '4.5%'} + ${mast} * .9 + 12px)` }}>
          <span>No. {pad(index + 1)}</span>
          <span>Vero Photography</span>
          <span>{open ? (count ? `${count} photographs` : '') : 'Coming soon'}</span>
        </div>
        <div className="gc-line">
          {g.line}
          <small>{open ? 'Open the gallery' : 'Coming soon'}</small>
          {phone && <Seal id={`gc-ring-${index}`} count={count} soon={!open} />}
        </div>
      </div>
      {inside && (
        <div className="gc-flapw" aria-hidden="true">
          <div className="gc-flap" />
        </div>
      )}
    </>
  );
  const common = {
    ref: coverRef,
    className: `gc-cover${open ? '' : ' gc-soon'}`,
    'data-testid': `gallery-name-${g.key}`,
    'data-open': open || undefined,
    'data-i': index,
    ...(pointer ?? {}),
  };
  return open ? (
    <Link {...common} to={`/gallery/${g.key}`} aria-label={`${g.title} gallery`} onClick={onClick} draggable={false}>
      {body}
    </Link>
  ) : (
    <div {...common} role="group" aria-label={`${g.title}, coming soon`} onClick={onClick}>
      {body}
    </div>
  );
};

/** A click that should open in a new tab or window is left to the browser. */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

// ---------------------------------------------------------------------------
// The computer: covers side by side.

const Shelf = () => {
  const summary = useSummary();
  const openGallery = useOpen();
  const run = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const names = useRef<(HTMLButtonElement | null)[]>([]);
  const dot = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const curRef = useRef(0);
  const [firstRef, box] = useBox<HTMLDivElement>();

  const toGallery = useCallback((i: number) => {
    const el = run.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (span * i) / (N - 1), behavior: scrollBehavior() });
  }, []);

  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = 0;
      const r = run.current?.getBoundingClientRect();
      const s = shelf.current;
      const first = cards.current[0];
      if (!r || !s || !first) return;
      const t = Math.min(1, Math.max(0, -r.top / (r.height - window.innerHeight)));
      const p = t * (N - 1);
      const cw = first.offsetWidth;
      const gap = parseFloat(getComputedStyle(s).columnGap) || 0;
      s.style.transform = `translateX(${window.innerWidth / 2 - cw / 2 - p * (cw + gap)}px)`;
      const near = Math.round(p);
      cards.current.forEach((el, i) => {
        if (!el) return;
        const d = Math.min(1, Math.abs(i - p));
        el.style.transform = `scale(${1 - d * 0.12})`;
        el.style.opacity = String(1 - d * 0.35);
        el.classList.toggle('gc-on', i === near && Math.abs(p - near) < 0.08);
        el.style.setProperty('--fmax', `${Math.max(120, Math.round(el.offsetWidth * 0.26))}px`);
      });
      // The dot under the names follows the covers, between whichever two it is between.
      const at = (i: number) => {
        const b = names.current[i];
        return b ? b.offsetLeft + b.offsetWidth / 2 : 0;
      };
      const lo = Math.floor(p);
      const hi = Math.min(N - 1, lo + 1);
      const x = at(lo) + (at(hi) - at(lo)) * (p - lo);
      if (dot.current) dot.current.style.left = `${x}px`;
      if (fill.current) fill.current.style.width = `${x}px`;
      stage.current?.style.setProperty('--gc-hint', String(Math.max(0, 1 - t * 8)));
      if (near !== curRef.current) {
        curRef.current = near;
        setCur(near);
      }
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    // A sideways swipe on a trackpad moves the covers too.
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 2) {
        e.preventDefault();
        window.scrollBy(0, e.deltaX);
      }
    };
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') toGallery(Math.min(N - 1, curRef.current + 1));
      if (e.key === 'ArrowLeft') toGallery(Math.max(0, curRef.current - 1));
    };
    frame();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    const el = stage.current;
    el?.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      el?.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [toGallery]);

  return (
    <div ref={run} className="gc-run" style={{ height: `${100 + (N - 1) * 55}svh` }}>
      <div ref={stage} className="gc-stage gc-wide" style={{ background: CREAM }}>
        <div className="gc-intro" style={{ top: SITE_HEADER_H + 26 }}>
          <Text textStyle="eyebrow" color="brand.accentText">
            Galleries
          </Text>
          <Text as="h1" fontFamily="heading" fontStyle="italic" fontWeight="400" fontSize="clamp(1.2rem, 1.8vw, 1.6rem)" color="brand.accentText" mt={1.5}>
            A collection of my recent work
          </Text>
        </div>
        <div className="gc-count" style={{ top: SITE_HEADER_H + 26 }}>
          <button type="button" aria-label="Previous gallery" disabled={cur === 0} onClick={() => toGallery(Math.max(0, cur - 1))}>
            &larr;
          </button>
          <span aria-live="polite">
            <b>{pad(cur + 1)}</b> / {pad(N)}
          </span>
          <button type="button" aria-label="Next gallery" disabled={cur === N - 1} onClick={() => toGallery(Math.min(N - 1, cur + 1))}>
            &rarr;
          </button>
        </div>
        <div ref={shelf} className="gc-shelf" style={{ top: SITE_HEADER_H + 96 }} data-testid="gallery-covers">
          {GALLERIES.map((g, i) => (
            <CoverCard
              key={g.key}
              index={i}
              summary={summary}
              box={box}
              eager={i < 2}
              phone={false}
              coverRef={(el) => {
                cards.current[i] = el;
                if (i === 0) (firstRef as { current: HTMLElement | null }).current = el;
              }}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                if (i === curRef.current && isOpen(g.key)) openGallery(e.currentTarget, g.key);
                else toGallery(i);
              }}
            />
          ))}
        </div>
        <div className="gc-rail">
          <div className="gc-track">
            <div ref={fill} className="gc-fill" />
            <div ref={dot} className="gc-dot" />
          </div>
          <div className="gc-names">
            {GALLERIES.map((g, i) => (
              <button
                key={g.key}
                type="button"
                ref={(el) => {
                  names.current[i] = el;
                }}
                className={i === cur ? 'gc-here' : undefined}
                aria-current={i === cur ? 'true' : undefined}
                onClick={() => toGallery(i)}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>
        <div className="gc-hint" aria-hidden="true">
          <span>Scroll to turn the pages</span>
          <i>&rarr;</i>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// The phone: one cover at a time, an iris between them, a dial to turn.

/** Six blades round a hexagonal opening of radius r, turned as it closes. */
const irisSvg = (W: number, H: number, r: number, turn: number) => {
  const cx = W / 2;
  const cy = H / 2;
  const big = Math.hypot(W, H);
  if (r >= big) return '';
  r = Math.max(r, 0.5);
  const pts = Array.from({ length: 6 }, (_, k) => {
    const a = turn + (k * Math.PI) / 3;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const far = pts.map((p, k) => {
    const q = pts[(k + 1) % 6];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / l) * big * 1.3, p[1] + (dy / l) * big * 1.3, dx / l, dy / l];
  });
  let blades = `<rect width="${W}" height="${H}" fill="#24201b"/>`;
  let edges = '';
  pts.forEach((p, k) => {
    const f = far[k];
    const n = (k + 1) % 6;
    const fn = far[n];
    edges += `<line x1="${p[0] - f[2] * 2}" y1="${p[1] - f[3] * 2}" x2="${f[0]}" y2="${f[1]}"/>`;
    blades += `<polygon points="${pts[n].join(',')} ${f[0]},${f[1]} ${fn[0]},${fn[1]}" fill="${k % 2 ? '#1f1b17' : '#28231e'}"/>`;
  });
  return `<defs><clipPath id="gc-outside"><path clip-rule="evenodd" d="M0 0H${W}V${H}H0Z M${pts.map((p) => p.join(' ')).join(' L')}Z"/></clipPath></defs><g clip-path="url(#gc-outside)">${blades}<g stroke="rgba(201,169,110,.85)" stroke-width="1">${edges}</g></g>`;
};

/** Where the dial points: straight at a gallery while it is open, turning only while the iris changes them. */
const dialAt = (p: number) => {
  const i = Math.floor(p);
  const u = p - i;
  if (u > 0.8 && i < N - 1) return i + (u - 0.8) / 0.4;
  if (u < 0.2 && i > 0) return i - (0.2 - u) / 0.4;
  return i;
};

const smooth = (t: number) => t * t * (3 - 2 * t);

const Flip = () => {
  const summary = useSummary();
  const openGallery = useOpen();
  const run = useRef<HTMLDivElement>(null);
  const iris = useRef<SVGSVGElement>(null);
  const dial = useRef<HTMLDivElement>(null);
  const knurl = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const card = useRef<HTMLElement | null>(null);
  const [areaRef, box] = useBox<HTMLDivElement>();
  const [shown, setShown] = useState(0);
  const state = useRef({ pos: 0, k: 1, idle: 0, dragging: false, teased: -1, shown: 0, press: null as null | { x: number; y: number } });
  const still = prefersReducedMotion();

  const peel = () => Math.max(124, Math.round(window.innerWidth * 0.3));
  const span = () => (run.current ? run.current.offsetHeight - window.innerHeight : 0);
  const runTop = () => (run.current ? run.current.getBoundingClientRect().top + window.scrollY : 0);
  const toGallery = useCallback((i: number, how: ScrollBehavior = scrollBehavior()) => {
    window.scrollTo({ top: runTop() + (span() * (i + 0.5)) / N, behavior: how });
  }, []);

  const placeDial = (q: number) => {
    items.current.forEach((el, i) => {
      if (!el) return;
      const a = ((i - q) * 30 * Math.PI) / 180;
      const vis = Math.cos(a);
      el.style.transform = `translateX(${Math.sin(a) * window.innerWidth * 0.52}px) scale(${0.7 + 0.3 * Math.max(0, vis)})`;
      el.style.opacity = String(Math.abs(a) > 1.45 ? 0 : Math.max(0.15, vis * vis));
      el.classList.toggle('gc-here', Math.abs(i - q) < 0.5);
    });
    if (knurl.current) knurl.current.style.backgroundPositionX = `${-q * 92}px`;
  };

  useEffect(() => {
    let raf = 0;
    const s = state.current;
    const frame = () => {
      raf = 0;
      const r = run.current?.getBoundingClientRect();
      if (!r) return;
      s.pos = Math.min(N - 1e-6, Math.max(0, (-r.top / (r.height - window.innerHeight)) * N));
      const i = Math.floor(s.pos);
      const u = s.pos - i;
      if (i !== s.shown) {
        s.shown = i;
        setShown(i);
      }
      let k = 1;
      if (!still) {
        if (u > 0.8 && i < N - 1) k = 1 - smooth((u - 0.8) / 0.2);
        else if (u < 0.2 && i > 0) k = smooth(u / 0.2);
      }
      s.k = k;
      const svg = iris.current;
      if (svg) {
        const W = svg.clientWidth;
        const H = svg.clientHeight;
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = irisSvg(W, H, k * Math.hypot(W, H) * 1.25, (1 - k) * 1.1 + i * 0.5);
      }
      if (!s.dragging) placeDial(dialAt(s.pos));
      s.idle = performance.now();
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    frame();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    // Arriving on a cover: once it has been still a moment, its corner lifts and drops back, to say it opens.
    const tease = still
      ? 0
      : window.setInterval(() => {
          const el = card.current;
          if (!el || s.teased === s.shown || s.k < 1 || s.dragging || s.press || performance.now() - s.idle < 700) return;
          if (!isOpen(GALLERIES[s.shown].key)) return;
          s.teased = s.shown;
          el.style.setProperty('--f', `${peel()}px`);
          window.setTimeout(() => {
            if (!s.press) el.style.removeProperty('--f');
          }, 1100);
        }, 200);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(tease);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pressing a cover peels its corner back onto the first photograph inside; letting go without moving opens it.
  const key = GALLERIES[shown].key;
  const pointer = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (!isOpen(key) || !insideOf(key, summary)) return;
      state.current.press = { x: e.clientX, y: e.clientY };
      e.currentTarget.style.setProperty('--f', `${peel()}px`);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const p = state.current.press;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
        state.current.press = null;
        e.currentTarget.style.removeProperty('--f');
      }
    },
    onPointerUp: () => {
      // The click that follows opens the gallery.
    },
    onPointerCancel: () => {
      state.current.press = null;
      card.current?.style.removeProperty('--f');
    },
  };

  // Turning the dial: a finger drags the ring and the page follows; let go and it settles on the nearest gallery.
  const drag = useRef({ x: 0, q: 0, moved: 0 });
  const dialHandlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      state.current.dragging = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, q: dialAt(state.current.pos), moved: 0 };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!state.current.dragging) return;
      const d = drag.current;
      d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x));
      const q = Math.min(N - 1, Math.max(0, d.q - (e.clientX - d.x) / (window.innerWidth * 0.26)));
      placeDial(q);
      window.scrollTo({ top: runTop() + (span() * (q + 0.5)) / N, behavior: 'instant' as ScrollBehavior });
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      state.current.dragging = false;
      if (drag.current.moved < 6) {
        // A tap on a name jumps straight to it.
        const hit = items.current.findIndex((el) => {
          if (!el || Number(el.style.opacity) < 0.3) return false;
          const b = el.getBoundingClientRect();
          return e.clientX >= b.left && e.clientX <= b.right;
        });
        if (hit >= 0) return toGallery(hit);
      }
      toGallery(Math.round(dialAt(state.current.pos)));
    },
    onPointerCancel: () => {
      state.current.dragging = false;
      toGallery(Math.round(dialAt(state.current.pos)));
    },
  };

  return (
    <div ref={run} className="gc-run" style={{ height: `${N * 100 + 10}svh` }}>
      <div className="gc-stage gc-phone" style={{ background: DARK }}>
        <VisuallyHidden as="h1">Galleries: a collection of my recent work</VisuallyHidden>
        <div ref={areaRef} className="gc-full" style={{ top: SITE_HEADER_H }} data-testid="gallery-covers">
          <CoverCard
            key={shown}
            index={shown}
            summary={summary}
            box={box}
            eager
            phone
            coverRef={(el) => {
              card.current = el;
              if (el) el.style.setProperty('--fmax', `${peel()}px`);
            }}
            pointer={pointer}
            onClick={(e) => {
              if (!plainClick(e)) return;
              e.preventDefault();
              const press = state.current.press;
              state.current.press = null;
              if (!isOpen(key)) return;
              if (press || still || !insideOf(key, summary)) openGallery(e.currentTarget, key);
            }}
          />
        </div>
        <svg ref={iris} className="gc-iris" style={{ top: SITE_HEADER_H }} aria-hidden="true" />
        <div ref={dial} className="gc-dial" {...dialHandlers} role="group" aria-label="Galleries">
          <span className="gc-mark" />
          {GALLERIES.map((g, i) => (
            <button
              key={g.key}
              type="button"
              tabIndex={0}
              ref={(el) => {
                items.current[i] = el;
              }}
              className="gc-item"
              aria-label={g.title}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') toGallery(i);
              }}
            >
              <b>{g.title}</b>
              <span>f/{STOPS[i]}</span>
            </button>
          ))}
          <div ref={knurl} className="gc-knurl" />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------

const CSS = `
@property --f { syntax: '<length>'; inherits: true; initial-value: 0px; }
.gc-run { position: relative; }
.gc-stage { position: sticky; top: 0; height: 100svh; overflow: hidden; }
.gc-cover { position: relative; display: block; overflow: hidden; color: #fff; container-type: inline-size; --f: 0px;
  transition: --f .6s cubic-bezier(.3,.7,.2,1); -webkit-tap-highlight-color: transparent; text-decoration: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.gc-cover:hover { text-decoration: none; }
.gc-cover:focus-visible { outline: 3px solid ${GOLD}; outline-offset: 4px; }
.gc-cover.gc-turning { transition: --f .9s cubic-bezier(.5,0,.2,1); }
.gc-under, .gc-page { position: absolute; inset: 0; }
.gc-under img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gc-peek { position: absolute; right: 10px; bottom: 10px; padding: 8px 12px; border-radius: 999px; background: #fff; color: #25211d;
  font-size: 9px; line-height: 1; letter-spacing: .22em; text-transform: uppercase; white-space: nowrap; box-shadow: 0 6px 16px rgba(0,0,0,.25); }
.gc-page { clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--f)), calc(100% - var(--f)) 100%, 0 100%); }
.gc-page > img, .gc-page > .gc-aerial { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.gc-page::before { content: ''; position: absolute; inset: 0; z-index: 1;
  background: linear-gradient(rgba(15,12,9,.42), rgba(15,12,9,0) 30%, rgba(15,12,9,0) 46%, rgba(15,12,9,.66)); }
.gc-mast { position: absolute; z-index: 2; left: 0; right: 0; top: 4.5%; text-align: center; font-family: var(--chakra-fonts-heading);
  font-weight: 300; line-height: .9; letter-spacing: .02em; text-transform: uppercase; white-space: nowrap; }
.gc-issue { position: absolute; z-index: 2; left: 6%; right: 6%; display: flex; justify-content: space-between; white-space: nowrap;
  font-size: clamp(8px, 2.5cqw, 10px); letter-spacing: .26em; text-transform: uppercase; border-top: 1px solid rgba(255,255,255,.55); padding-top: 8px; }
.gc-line { position: absolute; z-index: 2; left: 6%; right: 6%; bottom: calc(var(--fmax, 0px) + 12px); font-family: var(--chakra-fonts-heading);
  font-style: italic; font-size: clamp(1.05rem, 5.4cqw, 1.5rem); line-height: 1.2; text-shadow: 0 1px 14px rgba(0,0,0,.45); }
.gc-line small { display: block; margin-top: 12px; font-family: var(--chakra-fonts-body); font-style: normal; font-size: 9.5px; letter-spacing: .26em; text-transform: uppercase; }
.gc-seal { display: block; width: 112px; height: 112px; margin: 18px auto 0; filter: drop-shadow(0 6px 16px rgba(0,0,0,.35)); }
.gc-seal-words { font-family: var(--chakra-fonts-body); letter-spacing: 2.4px; text-transform: uppercase; font-style: normal; }
.gc-seal-open { font-family: var(--chakra-fonts-heading); font-style: italic; }
.gc-spin { transform-box: view-box; transform-origin: 50% 50%; animation: gc-turn 22s linear infinite; }
@keyframes gc-turn { to { transform: rotate(360deg); } }
.gc-flapw { position: absolute; right: 0; bottom: 0; width: var(--f); height: var(--f); z-index: 3; pointer-events: none; filter: drop-shadow(-5px -5px 9px rgba(20,14,8,.35)); }
.gc-flap { width: 100%; height: 100%; clip-path: polygon(100% 0, 0 100%, 0 0); background: linear-gradient(to bottom right, #fdfbf7 0%, #f3eee5 26%, #e2d9c9 44%, #cfc4b1 50%); }

.gc-intro { position: absolute; left: clamp(20px, 5vw, 80px); z-index: 2; }
.gc-count { position: absolute; right: clamp(20px, 5vw, 80px); z-index: 2; display: flex; align-items: center; gap: 14px; font-size: 13px; letter-spacing: .22em; color: #8c8378; }
.gc-count b { color: #25211d; font-weight: 500; }
.gc-count button { width: 38px; height: 38px; border-radius: 50%; border: 1px solid #d9cfbe; background: #fff; color: #25211d; font-size: 15px; cursor: pointer;
  display: grid; place-items: center; transition: border-color .2s, opacity .2s; }
.gc-count button:hover:not(:disabled) { border-color: ${GOLD}; }
.gc-count button:disabled { opacity: .35; cursor: default; }
.gc-shelf { position: absolute; left: 0; bottom: 128px; display: flex; align-items: center; gap: clamp(26px, 3.4vw, 56px); will-change: transform; }
.gc-shelf .gc-cover { flex: none; height: min(100%, 80vw); aspect-ratio: .77; cursor: pointer; transform-origin: 50% 60%;
  box-shadow: 0 2px 4px rgba(30,24,16,.1), 0 30px 60px -30px rgba(30,24,16,.55); }
.gc-shelf .gc-cover.gc-soon { cursor: default; }
@media (hover: hover) { .gc-shelf .gc-cover.gc-on:hover { --f: var(--fmax); } }
.gc-rail { position: absolute; left: 50%; bottom: 78px; transform: translateX(-50%); width: min(760px, 70vw); }
.gc-track { position: relative; height: 1px; background: #d9cfbe; }
.gc-fill { position: absolute; left: 0; top: 0; height: 1px; background: ${GOLD}; }
.gc-dot { position: absolute; top: -4px; width: 9px; height: 9px; margin-left: -4.5px; border-radius: 50%; background: ${GOLD}; }
.gc-names { display: flex; justify-content: space-between; margin-top: 12px; }
.gc-names button { background: none; border: 0; padding: 4px 0; cursor: pointer; font-size: 10px; line-height: 1; letter-spacing: .22em; text-transform: uppercase; color: #8c8378; transition: color .25s; }
.gc-names button.gc-here { color: #25211d; }
.gc-names button:hover { color: #8a6e35; }
.gc-hint { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); white-space: nowrap; display: flex; align-items: center; gap: 10px;
  font-size: 10px; letter-spacing: .24em; text-transform: uppercase; color: #8a6e35; opacity: var(--gc-hint, 1); pointer-events: none; }
.gc-hint i { display: inline-block; font-style: normal; font-size: 16px; animation: gc-nudge 1.6s ease-in-out infinite; }
@keyframes gc-nudge { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(7px); } }

.gc-full { position: absolute; left: 0; right: 0; bottom: calc(${DIAL_H}px + env(safe-area-inset-bottom, 0px)); }
.gc-full .gc-cover { position: absolute; inset: 0; }
.gc-full .gc-mast { top: 3.5%; }
.gc-full .gc-line { font-size: 1.35rem; left: 9%; right: 9%; text-align: center; bottom: 14px; }
.gc-full .gc-line small { display: none; }
.gc-iris { position: absolute; left: 0; width: 100%; height: calc(100% - ${SITE_HEADER_H}px - ${DIAL_H}px - env(safe-area-inset-bottom, 0px)); pointer-events: none; z-index: 5; }
.gc-dial { position: absolute; z-index: 6; left: 0; right: 0; bottom: 0; height: calc(${DIAL_H}px + env(safe-area-inset-bottom, 0px)); touch-action: none;
  user-select: none; -webkit-user-select: none; background: ${DARK}; border-top: 1px solid rgba(201,169,110,.35); overflow: hidden; }
.gc-knurl { position: absolute; left: 0; right: 0; top: ${DIAL_H - 12}px; height: 12px; background-image: repeating-linear-gradient(90deg, rgba(255,255,255,.28) 0 1px, transparent 1px 7px);
  -webkit-mask: linear-gradient(90deg, transparent, #000 25%, #000 75%, transparent); mask: linear-gradient(90deg, transparent, #000 25%, #000 75%, transparent); }
.gc-mark { position: absolute; left: 50%; top: 6px; width: 0; height: 0; margin-left: -5px; border: 5px solid transparent; border-top: 6px solid ${GOLD}; }
.gc-item { position: absolute; left: 50%; top: 20px; width: 120px; margin-left: -60px; text-align: center; color: rgba(255,255,255,.75); background: none; border: 0; padding: 0;
  will-change: transform, opacity; cursor: pointer; }
.gc-item.gc-here { color: #fff; }
.gc-item b { display: block; font-family: var(--chakra-fonts-heading); font-weight: 400; font-size: 19px; line-height: 1; }
.gc-item span { display: block; margin-top: 5px; font-family: var(--chakra-fonts-heading); font-size: 12px; color: ${GOLD_PALE}; }
.gc-item:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .gc-spin, .gc-hint i { animation: none; }
  .gc-cover, .gc-cover.gc-turning { transition: none; }
}
`;

/** Every gallery as a link, for screen readers and keyboards, whichever layout is showing. */
const LinkList = () => (
  <VisuallyHidden as="nav" aria-label="Galleries">
    <ul>
      {GALLERIES.filter((g) => isOpen(g.key)).map((g) => (
        <li key={g.key}>
          <Link to={`/gallery/${g.key}`}>{g.title}</Link>
        </li>
      ))}
    </ul>
  </VisuallyHidden>
);

const GalleryCovers = () => {
  const wide = useWide();
  return (
    <Box position="relative">
      <style>{CSS}</style>
      <LinkList />
      {wide ? <Shelf /> : <Flip />}
    </Box>
  );
};

export default GalleryCovers;
