import { Box, Flex, Text } from '@chakra-ui/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ring from '../data/gallery-ring.json';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';
import { CONTOUR_H, CONTOUR_W, contourPath } from '../utils/contours';
import { gridFile } from '../utils/gridSrcSet';
import { prefersReducedMotion } from '../utils/motion';
import { SITE_HEADER_H } from './siteHeader';
import { CuePill } from './ui/ScrollCue';

/**
 * The front page of the portfolio: her photographs on one long ribbon that
 * curves around whoever is looking, and the names of the galleries under it.
 * Drag it, swipe it, throw it. The name of the gallery in front of you is the
 * one lit; pointing at a name brings its photographs round, and a tap on a
 * name or on a photograph opens that gallery.
 *
 * THE CURVE is a real one, not flat cards turned a little. Seen from inside a
 * cylinder, every upright line stays upright and only changes height, so the
 * ribbon is painted one thin column at a time: for each column of the screen,
 * work out where on the cylinder it looks (`angle`) and how near that is
 * (`scale`), and draw that sliver of photograph at that height.
 *
 * Distances along the ribbon are in ribbon HEIGHTS, so a photograph is as wide
 * as its ratio and nothing moves when the window changes size.
 *
 * The photographs are src/data/gallery-ring.json, written by
 * `npm run wall-photos`.
 */

interface Print {
  category: GalleryCategory;
  src: string | null;
  ratio: number;
  tint: string;
}

/** The order of the names, and of the ribbon. */
const NAMES: { name: GalleryCategory; title: string }[] = [
  { name: 'weddings', title: 'Weddings' },
  { name: 'portraits', title: 'Portraits' },
  { name: 'maternity', title: 'Maternity' },
  { name: 'family', title: 'Family' },
  { name: 'proposals', title: 'Proposals' },
  { name: 'aerial', title: 'Aerial' },
];

/** A gallery with no photographs on the ribbon yet gets one drawn card, a survey map. */
const PRINTS: Print[] = NAMES.flatMap(({ name }) => {
  const own = (ring as Print[]).filter((p) => p.category === name);
  return own.length ? own : [{ category: name, src: null, ratio: 0.8, tint: '#2b2520' }];
});

const GAP = 0.022;
const STARTS: number[] = [];
let length = 0;
for (const p of PRINTS) {
  STARTS.push(length);
  length += p.ratio + GAP;
}
const LOOP = length;
const middleOf = (i: number) => STARTS[i] + PRINTS[i].ratio / 2;

const wrap = (v: number) => ((v % LOOP) + LOOP) % LOOP;
/** The short way round from one place on the ribbon to another. */
const shortest = (from: number, to: number) => {
  const d = wrap(to - from);
  return d > LOOP / 2 ? d - LOOP : d;
};
/** The photograph at a place on the ribbon (a gap belongs to the one before it). */
const printAt = (at: number) => {
  const t = wrap(at);
  let i = STARTS.length - 1;
  while (STARTS[i] > t) i -= 1;
  return i;
};

/**
 * Where a name brings the ribbon: its second photograph, so there is one of its
 * own on either side, or on a narrow screen its first upright one, so a whole
 * photograph stands in front and its neighbours show.
 */
const frontOf = (c: GalleryCategory) => {
  const own = PRINTS.flatMap((p, i) => (p.category === c ? [i] : []));
  const upright = window.innerWidth < 992 ? own.find((i) => PRINTS[i].ratio < 1) : undefined;
  return upright ?? own[1] ?? own[0];
};

const isOpen = (c: GalleryCategory) => !GALLERY_COMING_SOON.includes(c);

/** Ribbon heights a second, while nobody has touched it. */
const DRIFT = 0.045;

/** The curve at a given size: how round it is, and how tall it stands at the edge. */
const curveOf = (w: number, bend: number) => {
  const radius = w * (w < 768 ? 0.86 : 0.56) * (1 - 0.2 * bend);
  const eye = radius * 1.04;
  return { radius, eye, back: eye - radius };
};
const lookAt = (x: number, c: ReturnType<typeof curveOf>) => {
  const tilt = Math.atan2(x, c.eye);
  const angle = tilt + Math.asin((x * c.back) / (c.radius * Math.hypot(c.eye, x)));
  return { angle, scale: c.eye / (c.back + c.radius * Math.cos(angle)) };
};

const GalleryRing = () => {
  const navigate = useNavigate();
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const goTo = useRef<(c: GalleryCategory) => void>(() => undefined);
  const open = useRef<(c: GalleryCategory) => void>(() => undefined);
  const [lit, setLit] = useState<GalleryCategory>('weddings');
  const [touched, setTouched] = useState(false);

  open.current = (c) => {
    if (isOpen(c)) navigate(`/gallery/${c}`);
  };

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!box || !canvas || !ctx) return;
    const still = prefersReducedMotion();

    let w = 0;
    let h = 0;
    let tall = 0;
    let dpr = 1;
    // Starts a few photographs early and rolls round to the first wedding.
    const first = middleOf(frontOf('weddings'));
    let pos = first - (still ? 0 : 5);
    let speed = 0;
    let target: number | null = still ? null : first;
    let heading: GalleryCategory | null = 'weddings';
    let held = false;
    let idle = !still;
    let bend = 0;
    let lean = 0;
    let leanTo = 0;
    let current: GalleryCategory = 'weddings';
    let raf = 0;
    let last = 0;
    let onScreen = true;

    // ── Photographs ──
    const images: (HTMLImageElement | HTMLCanvasElement | null)[] = PRINTS.map(() => null);
    const asked = PRINTS.map(() => false);
    const landed = PRINTS.map(() => 0);
    const ask = (i: number) => {
      if (asked[i]) return;
      asked[i] = true;
      const { src, ratio } = PRINTS[i];
      if (!src) {
        images[i] = mapCard(ratio);
        landed[i] = 1;
        return;
      }
      const need = ratio * tall * 1.15 * dpr;
      const img = new Image();
      img.decoding = 'async';
      img.src = gridFile(src, need <= 440 ? 400 : need <= 900 || w < 768 ? 800 : 1600);
      img
        .decode()
        .then(() => {
          images[i] = img;
          landed[i] = performance.now();
          wake();
        })
        .catch(() => undefined);
    };
    /** Everything on screen, and a screen's worth either side of it. */
    const askAround = (at: number) => {
      const reach = tall ? (w * 1.3) / tall : 3;
      PRINTS.forEach((p, i) => {
        if (Math.abs(shortest(at, middleOf(i))) < reach + p.ratio / 2) ask(i);
      });
    };

    const measure = () => {
      const rect = box.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      w = rect.width;
      h = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, w < 768 ? 2.5 : 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // Tall enough to fill the box at the edges, where the ribbon is nearest.
      tall = h / lookAt(w / 2, curveOf(w, 0)).scale / 1.05;
      askAround(target ?? pos);
      wake();
    };

    const draw = (now: number) => {
      const W = canvas.width;
      const H = canvas.height;
      const c = curveOf(w, bend);
      const high = tall * (1 - 0.07 * bend);
      const step = dpr >= 2 ? 2 : 1;
      let fading = false;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingQuality = 'high';
      let from = lookAt(-w / 2, c).angle;
      for (let X = 0; X < W; X += step) {
        const x = (X + step) / dpr - w / 2;
        const { angle, scale } = lookAt(x, c);
        const t0 = wrap(pos + (from * c.radius) / tall);
        const wide = ((angle - from) * c.radius) / tall;
        from = angle;
        const i = printAt(t0);
        const { ratio, tint } = PRINTS[i];
        const into = t0 - STARTS[i];
        const inside = Math.min(wide, ratio - into);
        if (inside <= 0) continue;
        const y = (h / 2 + lean * h * (scale - 1) - (high * scale) / 2) * dpr;
        const size = high * scale * dpr;
        // A column half on a photograph and half on the gap is drawn half strength,
        // or the edges would crawl as the ribbon moves.
        const cover = inside / wide;
        const img = images[i];
        const shown = img ? Math.min(1, (now - landed[i]) / 450) : 0;
        if (shown < 1) {
          fading ||= !!img;
          ctx.globalAlpha = cover;
          ctx.fillStyle = tint;
          ctx.fillRect(X, y, step, size);
        }
        if (img && shown > 0) {
          const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
          const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
          const sx = Math.min(iw - 0.5, (into / ratio) * iw);
          ctx.globalAlpha = cover * shown;
          ctx.drawImage(img, sx, 0, Math.max(0.5, Math.min(iw - sx, (inside / ratio) * iw)), ih, X, y, step, size);
        }
      }
      ctx.globalAlpha = 1;
      return fading;
    };

    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      const before = pos;
      if (!held) {
        if (target !== null) {
          const d = shortest(pos, target);
          const next = d * (1 - Math.exp(-3.4 * dt));
          pos += next;
          speed = next / dt;
          if (Math.abs(d) < 0.002) {
            pos = target;
            target = null;
            heading = null;
            speed = 0;
          }
        } else if (Math.abs(speed) > 0.25) {
          pos += speed * dt;
          speed *= Math.exp(-2.1 * dt);
        } else if (idle) {
          pos += DRIFT * dt;
          speed = DRIFT;
        } else if (speed !== 0) {
          // Come to rest with a photograph square in front.
          target = middleOf(printAt(pos + speed * 0.3));
        }
      }
      pos = wrap(pos);
      const bendTo = still ? 0 : Math.min(1, Math.abs(speed) / 6);
      bend += (bendTo - bend) * (1 - Math.exp(-6 * dt));
      lean += (leanTo - lean) * (1 - Math.exp(-4 * dt));
      const front = heading ?? PRINTS[printAt(pos)].category;
      if (front !== current) {
        current = front;
        setLit(front);
      }
      askAround(pos);
      const fading = draw(now);
      const moving = pos !== before || held || target !== null || idle || Math.abs(leanTo - lean) > 0.001 || bend > 0.002;
      if ((moving || fading) && onScreen) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const wake = () => {
      if (!raf && onScreen && w) raf = requestAnimationFrame(tick);
    };

    goTo.current = (c) => {
      if (heading === c || (heading === null && PRINTS[printAt(pos)].category === c)) return;
      idle = false;
      heading = c;
      target = middleOf(frontOf(c));
      askAround(target);
      if (still) pos = target;
      wake();
    };

    // ── Hands ──
    let startX = 0;
    let lastX = 0;
    let lastAt = 0;
    let far = 0;
    let pointer = -1;
    const categoryUnder = (clientX: number) => {
      const x = clientX - box.getBoundingClientRect().left - w / 2;
      const c = curveOf(w, bend);
      return PRINTS[printAt(pos + (lookAt(x, c).angle * c.radius) / tall)].category;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || pointer !== -1) return;
      pointer = e.pointerId;
      startX = lastX = e.clientX;
      lastAt = e.timeStamp;
      far = 0;
      held = true;
      idle = false;
      target = null;
      heading = null;
      speed = 0;
      box.setPointerCapture(e.pointerId);
      box.dataset.held = 'true';
      wake();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        const r = box.getBoundingClientRect();
        leanTo = still ? 0 : (0.5 - (e.clientY - r.top) / r.height) * 0.3;
        if (pillRef.current) pillRef.current.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
        wake();
      }
      if (e.pointerId !== pointer) return;
      const by = -(e.clientX - lastX) / tall;
      const dt = Math.max(0.004, (e.timeStamp - lastAt) / 1000);
      far = Math.max(far, Math.abs(e.clientX - startX));
      pos = wrap(pos + by);
      speed = speed * 0.6 + (by / dt) * 0.4;
      lastX = e.clientX;
      lastAt = e.timeStamp;
      if (far > 6) setTouched(true);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      held = false;
      delete box.dataset.held;
      // Held still before letting go: it stays where it was put.
      if (e.timeStamp - lastAt > 90) speed = 0;
      speed = Math.max(-9, Math.min(9, speed));
      if (e.type === 'pointerup' && far <= 6) {
        open.current(categoryUnder(e.clientX));
        return;
      }
      if (still || Math.abs(speed) < 0.25) target = middleOf(printAt(pos));
      wake();
    };
    const leave = () => {
      leanTo = 0;
      wake();
    };
    // Sideways on a trackpad turns the ribbon; up and down stays the page's.
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      idle = false;
      heading = null;
      target = null;
      pos = wrap(pos + e.deltaX / tall);
      speed = Math.sign(e.deltaX) * 0.3;
      setTouched(true);
      wake();
    };

    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', leave);
    box.addEventListener('wheel', wheel, { passive: false });
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    seen.observe(box);
    measure();
    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      seen.disconnect();
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('pointerleave', leave);
      box.removeEventListener('wheel', wheel);
    };
  }, []);

  return (
    <Flex
      direction="column"
      bg="white"
      minH="100svh"
      pt={{ base: `${SITE_HEADER_H + 18}px`, md: `${SITE_HEADER_H + 26}px` }}
      pb={{ base: 8, md: 9 }}
      justify="space-between"
      gap={{ base: 5, md: 7 }}
    >
      <Text
        as="h1"
        fontFamily="heading"
        fontStyle="italic"
        fontWeight="400"
        fontSize={{ base: '1.375rem', md: '1.625rem' }}
        lineHeight="1.2"
        color="brand.accentText"
        textAlign="center"
        px={4}
      >
        A collection of my recent work
      </Text>

      <Box
        ref={boxRef}
        data-testid="gallery-ring"
        position="relative"
        flex="1"
        minH={{ base: '300px', md: '340px' }}
        maxH={{ base: '560px', md: '900px' }}
        overflow="hidden"
        userSelect="none"
        cursor={{ base: 'grab', md: 'none' }}
        sx={{
          touchAction: 'pan-y',
          WebkitTapHighlightColor: 'transparent',
          WebkitTouchCallout: 'none',
          '& .ring-pill': { opacity: 0, transition: 'opacity 0.25s ease' },
          '& .ring-pill > div': { transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)' },
          '&[data-held] .ring-pill > div': { transform: 'translate(-50%, -50%) scale(0.78)' },
          '@media (hover: hover)': { '&:hover .ring-pill': { opacity: 1 } },
        }}
      >
        <Box as="canvas" ref={canvasRef} aria-hidden="true" position="absolute" inset={0} w="100%" h="100%" display="block" />
        {/* The hand: follows a mouse over the ribbon. */}
        <Box ref={pillRef} className="ring-pill" aria-hidden="true" position="absolute" left={0} top={0} pointerEvents="none">
          <Flex
            align="center"
            justify="center"
            gap={2.5}
            boxSize="104px"
            borderRadius="full"
            bg="rgba(255, 255, 255, 0.9)"
            color="brand.accentTextDeep"
            transform="translate(-50%, -50%)"
          >
            <Chevron flip />
            <Text as="span" fontFamily="heading" fontSize="1.25rem" lineHeight="1">
              Drag
            </Text>
            <Chevron />
          </Flex>
        </Box>
        {/* And its stand-in on a phone, until the first swipe. */}
        <Flex
          display={{ base: 'flex', md: 'none' }}
          position="absolute"
          left={0}
          right={0}
          bottom="34px"
          justify="center"
          pointerEvents="none"
          opacity={touched ? 0 : 1}
          transition="opacity 0.35s ease"
        >
          <CuePill label="Swipe" arrow="across" onPhoto />
        </Flex>
      </Box>

      <Flex
        as="nav"
        aria-label="Galleries"
        wrap="wrap"
        justify="center"
        align="baseline"
        columnGap={{ base: 6, md: 'clamp(28px, 3.4vw, 76px)' }}
        rowGap={{ base: 1, md: 2 }}
        px={{ base: 4, md: 8 }}
        maxW={{ base: '400px', md: 'none' }}
        mx="auto"
      >
        {NAMES.map(({ name, title }) => {
          const live = isOpen(name);
          const on = lit === name;
          return (
            <Box
              key={name}
              data-testid={`gallery-name-${name}`}
              data-lit={on || undefined}
              {...(live ? { as: Link, to: `/gallery/${name}` } : {})}
              onMouseEnter={() => goTo.current(name)}
              onFocus={() => goTo.current(name)}
              position="relative"
              py={{ base: 1, md: 2 }}
              fontFamily="heading"
              fontWeight="300"
              fontSize={{ base: '2.125rem', md: 'clamp(2rem, 3.35vw, 4.25rem)' }}
              lineHeight="1.15"
              color={on ? 'gray.800' : '#8c8378'}
              transition="color 0.45s ease"
              cursor={live ? 'pointer' : 'default'}
              _hover={{ textDecoration: 'none' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accentText', outlineOffset: '4px' }}
              sx={{
                WebkitTapHighlightColor: 'transparent',
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: { base: '2px', md: '4px' },
                  height: '2px',
                  bg: 'brand.accent',
                  transform: on ? 'scaleX(1)' : 'scaleX(0)',
                  transformOrigin: on ? '0 50%' : '100% 50%',
                  transition: 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
                },
              }}
            >
              {title}
              {!live && (
                <Text as="span" fontFamily="body" fontSize="xs" color="gray.600" ml={2} letterSpacing="0.04em">
                  soon
                </Text>
              )}
            </Box>
          );
        })}
      </Flex>
    </Flex>
  );
};

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg width="7" height="12" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M1 1l5 5-5 5" />
  </svg>
);

/** Aerial, until it opens: gold contour lines, the way a map draws land seen from above. */
function mapCard(ratio: number): HTMLCanvasElement {
  const card = document.createElement('canvas');
  card.height = 1000;
  card.width = Math.round(1000 * ratio);
  const c = card.getContext('2d');
  if (c) {
    c.fillStyle = '#2b2520';
    c.fillRect(0, 0, card.width, card.height);
    const zoom = card.height / CONTOUR_H;
    c.translate(card.width / 2 - (CONTOUR_W * zoom) / 2 + 420, 0);
    c.scale(zoom, zoom);
    c.strokeStyle = 'rgba(201, 169, 110, 0.6)';
    c.lineWidth = 0.9;
    c.stroke(new Path2D(contourPath()));
  }
  return card;
}

export default GalleryRing;
