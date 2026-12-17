import { Box } from '@chakra-ui/react';
import { type MotionValue } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import wall from '../data/wall-photos.json';
import { gridSrcSet } from '../utils/gridSrcSet';
import { prefersReducedMotion } from '../utils/motion';

/**
 * The photographs floating around the home camera once it has pulled back
 * (asked for 2026-12-17: the settled screen was the camera on plain white).
 *
 * ONE WORLD, ONE ZOOM. The prints hang in the space around the camera and
 * shrink by the same factor it does, so pulling back brings them in from past
 * the edges of the screen and they stop where they belong. Three layers, each
 * pulling back a little slower or faster than the camera, is what reads as
 * depth.
 *
 * ONE CANVAS, NOT FORTY ELEMENTS. As elements, the browser kept every print as
 * a picture at the size it first met it, several times too big, ran out of
 * graphics memory on a 2560px monitor and left holes in the prints and in the
 * camera. A canvas costs one screenful whatever is on it.
 *
 * Until a photograph arrives its print shows a blurred stand-in that ships
 * inside the page, so a slow connection sees soft photographs, never blanks.
 *
 * The middle stays clear: nothing is placed behind the title or the button.
 * They tuck a little behind the camera itself.
 */
export interface PrintSpace {
  vw: number;
  vh: number;
  /** The settled camera, and the top of the words and of the button, in px. */
  centreY: number;
  cameraW: number;
  cameraH: number;
  headerTop: number;
  buttonTop: number;
  /** The screen the visitor can actually see: without a phone browser's toolbars. */
  visibleH: number;
}

interface Print { photo: number; x: number; y: number; w: number; tilt: number; layer: number; beat: number }

const LAYERS = [
  { pull: 0.82, follow: 7, drift: 10 },
  { pull: 1, follow: 15, drift: 24 },
  { pull: 1.16, follow: 28, drift: 44 },
] as const;

const { photos, cols, rows, sheet } = wall;

/** The same scatter every time: a resize must not reshuffle the room. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** x is measured from the middle of the screen, y from its top. */
function arrange(space: PrintSpace): Print[] {
  const { vw, vh, centreY, cameraW, cameraH, buttonTop } = space;
  const out: Print[] = [];
  const add = (x: number, y: number, w: number, layer: number) => {
    const n = out.length;
    out.push({ photo: n % photos.length, x, y, w, layer, tilt: (noise(n + 50) - 0.5) * 15, beat: noise(n + 90) });
  };

  if (vw < 768) return phone(space);

  const cell = Math.min(310, Math.max(168, vw / 8.6));
  const count = Math.max(3, Math.round((vh - 40) / (cell * 1.02)));
  const rowH = (vh - 40) / count;
  for (let r = 0; r < count; r++)
    for (const side of [-1, 1]) {
      const seed = r * 20 + (side > 0 ? 10 : 0);
      const y = 72 + rowH * (r + 0.42) + (noise(seed) - 0.5) * rowH * 0.34;
      const reach = cell * 0.62;
      // How far from the middle this row may start.
      const beside = Math.max(
        y - reach < centreY - cameraH / 2 ? (vw < 992 ? 262 : 340) : 0,
        y + reach > centreY - cameraH / 2 && y - reach < buttonTop ? cameraW / 2 - 24 : 0,
        y + reach > buttonTop ? 205 : 0,
      );
      let x = beside + cell * 0.1 + noise(seed + 1) * cell * 0.16;
      for (let c = 0; x < vw / 2 - cell * 0.12; c++) {
        const layer = Math.floor(noise(seed + c * 3 + 2) * 3);
        const ratio = photos[out.length % photos.length].ratio;
        const w = cell * (ratio > 1 ? 0.94 : 0.68) * (0.84 + layer * 0.14);
        add(side * (x + w / 2), y + (noise(seed + c * 5 + 3) - 0.5) * rowH * 0.46, w, layer);
        x += w + cell * (0.06 + noise(seed + c * 7 + 4) * 0.14);
      }
    }
  return out;
}

/**
 * A phone: a collage, every print whole on the screen (Alex, 2026-12-17: they
 * were "only on the sides", half of each one past the edge, and few enough to
 * look arranged). The prints overlap each other the way prints pile up on a
 * table, but NOTHING overlaps the name, the camera or Book a Session, with
 * room to breathe around each (his second look: "too congested"). The scroll
 * cue may sit over them. More of them below the camera than above it, where
 * the name already fills the screen.
 *
 * Each print asks for a place and a size; one that would touch the words, the
 * camera or the button shrinks until it fits, and is left out if it cannot.
 */
interface Rect { l: number; t: number; r: number; b: number }

function phone({ vw, centreY, cameraW, cameraH, headerTop, buttonTop, visibleH }: PrintSpace): Print[] {
  const out: Print[] = [];
  const s = Math.min(1.2, vw / 390);
  const half = vw / 2;
  /** Breathing room kept clear around the words, the camera and the button. */
  const AIR = 16;
  // The camera's picture has clear margins: the body itself is about 74% of
  // its frame each way (measured at 360, 390 and 430).
  const camX = cameraW * 0.37;
  const camTop = centreY - cameraH * 0.365;
  const camBottom = centreY + cameraH * 0.365;
  // Book a Session is 258 wide and 64 tall on a phone.
  const buttonEnd = buttonTop + 64;
  // x from the middle of the screen, y from its top. The name is a narrow
  // line of spaced capitals over a 309 wide, two line title.
  const keepOut: Rect[] = [
    { l: -122, t: headerTop - 8, r: 122, b: headerTop + 44 },
    { l: -158, t: headerTop + 44, r: 158, b: headerTop + 128 },
    { l: -camX, t: camTop, r: camX, b: camBottom },
    { l: -130, t: buttonTop, r: 130, b: buttonEnd },
  ].map((k) => ({ l: k.l - AIR, t: k.t - AIR, r: k.r + AIR, b: k.b + AIR }));

  const used = new Set<number>();
  /**
   * A print centred near (x, y), kept inside the band [top, bottom] it belongs
   * to. `wide` takes the next landscape photograph, for the short gaps where a
   * tall one would have to shrink to a stamp.
   */
  const place = (x: number, y: number, width: number, layer: number, top: number, bottom: number, wide = false) => {
    let photo = -1;
    for (let i = 0; i < photos.length && photo < 0; i++)
      if (!used.has(i) && (!wide || photos[i].ratio > 1.2)) photo = i;
    if (photo < 0) return;
    const n = out.length;
    const ratio = photos[photo].ratio;
    const tilt = (noise(n + 50) - 0.5) * (wide ? 9 : 14);
    const t = (Math.abs(tilt) * Math.PI) / 180;
    for (let w = width * s; w >= width * s * 0.55; w *= 0.93) {
      const h = (w - 6) / ratio + 6;
      // Half the tilted print's footprint, plus room for its sway.
      const bw = (w * Math.cos(t) + h * Math.sin(t)) / 2 + 7;
      const bh = (h * Math.cos(t) + w * Math.sin(t)) / 2 + 7;
      if (bottom - top < bh * 2) continue;
      const px = Math.max(-(half - bw), Math.min(half - bw, x));
      const py = Math.max(top + bh, Math.min(bottom - bh, y));
      const box = { l: px - bw, t: py - bh, r: px + bw, b: py + bh };
      if (keepOut.some((k) => box.l < k.r && box.r > k.l && box.t < k.b && box.b > k.t)) continue;
      used.add(photo);
      out.push({ photo, x: px, y: py, w, layer, tilt, beat: noise(n + 90) });
      return;
    }
  };

  const titleEnd = headerTop + 128 + AIR;
  const edge = visibleH - 6;
  const side = (half + camX + AIR) / 2;
  // Down both sides of the camera, overlapping each other, from just under the title.
  const colTop = titleEnd;
  const colEnd = buttonTop - AIR;
  const col = (f: number) => colTop + (colEnd - colTop) * f;
  place(-side, col(0.1), 84, 1, colTop, colEnd);
  place(side, col(0.16), 82, 2, colTop, colEnd);
  place(-side + 3, col(0.38), 88, 2, colTop, colEnd);
  place(side - 2, col(0.46), 86, 0, colTop, colEnd);
  place(-side - 2, col(0.66), 84, 0, colTop, colEnd);
  place(side + 2, col(0.74), 84, 1, colTop, colEnd);
  place(-side + 1, col(0.92), 80, 1, colTop, colEnd);
  place(side, col(0.97), 78, 2, colTop, colEnd);
  // Between the camera and the button: short, so wide photographs.
  const gapTop = camBottom + AIR;
  place(-half * 0.28, (gapTop + colEnd) / 2, 84, 1, gapTop, colEnd, true);
  place(half * 0.24, (gapTop + colEnd) / 2 + 3, 80, 2, gapTop, colEnd, true);
  // Under the button, across the screen and round the scroll cue.
  const lowTop = buttonEnd + 12;
  place(-half * 0.64, edge, 100, 1, lowTop, edge, true);
  place(-half * 0.2, edge, 96, 0, lowTop, edge, true);
  place(half * 0.24, edge, 98, 2, lowTop, edge, true);
  place(half * 0.66, edge, 96, 1, lowTop, edge, true);
  return out;
}

interface HeroPrintsProps {
  space: PrintSpace;
  /** How many times its settled size the camera is right now. 1 when it has landed. */
  zoom: MotionValue<number>;
  /** The hero's scroll, 0 to 1, and where in it everything has settled. */
  progress: MotionValue<number>;
  settled: number;
  /** The pointer is on Book a Session: the prints part to make room for it. */
  parted: boolean;
}

/** Room around a print for its shadow, in CSS pixels. */
const MARGIN = 46;
/** Nothing shows past the camera until it is about this many times its settled size. */
const NEAR = 7;
/** Few at a time, so they never crowd out the photograph on the camera. */
const AT_ONCE = 4;
const SHADOWS = [
  { y: 8, blur: 18, ink: 'rgba(44,41,37,0.26)' },
  { y: 13, blur: 28, ink: 'rgba(44,41,37,0.32)' },
  { y: 18, blur: 38, ink: 'rgba(44,41,37,0.38)' },
];

/**
 * The smallest built size that fills the print. Picked here rather than by a
 * srcset: a canvas measures a srcset image in its scaled size and crops wrong.
 */
const fileFor = (url: string, width: number) => {
  const sizes = (gridSrcSet(url) ?? '').split(', ').map((entry) => entry.split(' '));
  return sizes.find(([, w]) => parseInt(w, 10) >= width)?.[0] ?? url;
};

interface Sprite { print: Print; w: number; h: number; art: HTMLCanvasElement; photo?: HTMLImageElement; mix: number; lift: number; box: [number, number, number, number] }

const HeroPrints = ({ space, zoom, progress, settled, parted }: HeroPrintsProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  const partedRef = useRef(parted);
  partedRef.current = parted;
  const loaded = useRef(new Map<number, HTMLImageElement>());
  const { vw, vh, centreY, cameraW, cameraH, headerTop, buttonTop, visibleH } = space;

  useEffect(() => {
    const canvas = canvasRef.current;
    const area = canvas?.parentElement?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !area || !ctx) return;

    const still = prefersReducedMotion();
    const density = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);

    const frameW = vw < 768 ? 3 : 5;
    // A little sharper than the screen on an ordinary monitor: they tilt.
    const grain = Math.max(1.5, density);
    const sprites: Sprite[] = arrange({ vw, vh, centreY, cameraW, cameraH, headerTop, buttonTop, visibleH })
      .sort((a, b) => a.layer - b.layer)
      .map((print) => ({
        print,
        w: print.w,
        h: (print.w - frameW * 2) / photos[print.photo].ratio + frameW * 2,
        art: document.createElement('canvas'),
        mix: 0,
        lift: 0,
        box: [0, 0, 0, 0],
      }));

    let ended = false;
    let frame = 0;
    let wanted = false;
    const stand = new window.Image();

    /** The print as it hangs: shadow, white border, stand-in, photograph. */
    const paint = (s: Sprite) => {
      const first = !s.art.width || s.mix === 0;
      if (first) {
        s.art.width = Math.ceil((s.w + MARGIN * 2) * grain);
        s.art.height = Math.ceil((s.h + MARGIN * 2) * grain);
      }
      const c = s.art.getContext('2d');
      if (!c) return;
      c.setTransform(grain, 0, 0, grain, MARGIN * grain, MARGIN * grain);
      if (first) {
        const shadow = SHADOWS[s.print.layer];
        c.shadowColor = shadow.ink;
        c.shadowBlur = shadow.blur * grain;
        c.shadowOffsetY = shadow.y * grain;
        c.fillStyle = 'white';
        c.fillRect(0, 0, s.w, s.h);
        c.shadowColor = 'transparent';
      }
      c.imageSmoothingQuality = 'high';
      const inner = [frameW, frameW, s.w - frameW * 2, s.h - frameW * 2] as const;
      if (stand.naturalWidth && s.mix < 1) {
        const cw = stand.naturalWidth / cols;
        const ch = stand.naturalHeight / rows;
        // Half a pixel in on each side, or the neighbouring photograph bleeds in.
        c.drawImage(stand, (s.print.photo % cols) * cw + 0.5, Math.floor(s.print.photo / cols) * ch + 0.5, cw - 1, ch - 1, ...inner);
      }
      if (s.photo && s.mix > 0) {
        const { naturalWidth: nw, naturalHeight: nh } = s.photo;
        const ratio = inner[2] / inner[3];
        const cropW = Math.min(nw, nh * ratio);
        const cropH = cropW / ratio;
        c.globalAlpha = s.mix;
        c.drawImage(s.photo, (nw - cropW) / 2, (nh - cropH) / 2, cropW, cropH, ...inner);
        c.globalAlpha = 1;
      }
    };

    const pointer = { x: 0, y: 0, mx: 0, my: 0, hit: null as Sprite | null };
    let part = 1;
    let last = 0;

    const draw = (now: number) => {
      frame = 0;
      const dt = Math.min(50, now - last || 16);
      last = now;
      const z = still ? 1 : Math.max(1, zoom.get());
      const at = progress.get();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const box = canvas.getBoundingClientRect();
      if (z >= NEAR || box.bottom < 0) return;

      const ease = (from: number, to: number, ms: number) => from + (to - from) * (1 - Math.exp(-dt / ms));
      pointer.mx = ease(pointer.mx, pointer.x, 260);
      pointer.my = ease(pointer.my, pointer.y, 260);
      part = still ? 1 : ease(part, partedRef.current ? 1.09 : 1, 240);
      const after = still ? 0 : Math.max(0, at - settled) / (1 - settled);
      ctx.globalAlpha = still ? Math.min(1, Math.max(0, (at / settled - 0.7) / 0.3)) : 1;

      for (const s of sprites) {
        const { print } = s;
        const layer = LAYERS[print.layer];
        if (s.photo && s.mix < 1) {
          s.mix = Math.min(1, s.mix + dt / 450);
          paint(s);
        }
        s.lift = ease(s.lift, pointer.hit === s ? 1 : 0, 110);
        const scale = Math.pow(z, layer.pull) * part;
        const sway = still ? 0 : Math.sin((now / 1000) * (0.42 + print.beat * 0.3) + print.beat * 40);
        const x = width / 2 + print.x * scale + pointer.mx * layer.follow * 2;
        const y = centreY + (print.y - centreY) * scale + pointer.my * layer.follow * 2 - after * layer.drift + sway * 7;
        const size = scale * (1 + s.lift * 0.07);
        const w = (s.w + MARGIN * 2) * size;
        const h = (s.h + MARGIN * 2) * size;
        s.box = [x, y, (s.w * size) / 2, (s.h * size) / 2];
        const reach = Math.hypot(w, h) / 2;
        if (x + reach < 0 || x - reach > width || y + reach < 0 || y - reach > height) continue;
        const turn = ((print.tilt + sway * 1.1) * (1 - s.lift * 0.6) * Math.PI) / 180;
        const cos = Math.cos(turn) * density;
        const sin = Math.sin(turn) * density;
        ctx.setTransform(cos, sin, -sin, cos, x * density, y * density);
        ctx.drawImage(s.art, -w / 2, -h / 2, w, h);
      }
      if (!still || sprites.some((s) => s.photo && s.mix < 1)) wake();
    };
    const wake = () => {
      if (!frame && !ended) frame = requestAnimationFrame(draw);
    };

    /** The photographs, from the first sign of scrolling, a few at a time. */
    const fetchAll = () => {
      wanted = true;
      const queue = sprites.filter((s) => {
        s.photo = loaded.current.get(s.print.photo);
        return !s.photo;
      });
      const next = () => {
        const s = queue.shift();
        if (!s || ended) return;
        const img = new window.Image();
        img.decoding = 'async';
        img.setAttribute('fetchpriority', 'low');
        img.onload = () => {
          loaded.current.set(s.print.photo, img);
          s.photo = img;
          wake();
          next();
        };
        img.onerror = next;
        img.src = fileFor(photos[s.print.photo].src, s.w * density);
      };
      for (let i = 0; i < AT_ONCE; i++) next();
    };

    stand.onload = () => {
      if (ended) return;
      sprites.forEach((s) => s.mix === 0 && paint(s));
      wake();
    };
    stand.src = sheet;
    sprites.forEach(paint);

    const onScroll = () => {
      if (!wanted && progress.get() > 0.01) fetchAll();
      wake();
    };
    onScroll();
    const stops = [progress.on('change', onScroll), zoom.on('change', wake)];
    window.addEventListener('scroll', wake, { passive: true });

    // A way into the galleries on a computer. Not on a phone, where a thumb
    // resting at the edge would open one by accident, and not for a keyboard:
    // the menu holds the same links.
    const under = (e: MouseEvent) => {
      if ((e.target as Element).closest('a, button, h1, [data-hero-camera]') || zoom.get() > 1.5) return null;
      const box = canvas.getBoundingClientRect();
      const px = e.clientX - box.left;
      const py = e.clientY - box.top;
      return [...sprites].reverse().find(({ box: [x, y, w, h] }) => Math.abs(px - x) < w && Math.abs(py - y) < h) ?? null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (!still) {
        pointer.x = 0.5 - e.clientX / window.innerWidth;
        pointer.y = 0.5 - e.clientY / window.innerHeight;
      }
      pointer.hit = under(e);
      area.style.cursor = pointer.hit ? 'pointer' : '';
    };
    const leave = () => {
      pointer.hit = null;
      area.style.cursor = '';
    };
    const open = (e: MouseEvent) => {
      const hit = under(e);
      if (!hit) return;
      // Its gallery, not its own page: a photograph can be taken down, or be a
      // gallery's cover without being in it.
      const to = `/gallery/${photos[hit.print.photo].src.split('/')[3]}`;
      if (e.metaKey || e.ctrlKey) window.open(to, '_blank', 'noopener');
      else navigate(to);
    };
    const mouse = window.matchMedia('(hover: hover)').matches;
    if (mouse) {
      area.addEventListener('pointermove', move, { passive: true });
      area.addEventListener('pointerleave', leave);
      area.addEventListener('click', open);
    }

    return () => {
      ended = true;
      cancelAnimationFrame(frame);
      stops.forEach((stop) => stop());
      window.removeEventListener('scroll', wake);
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerleave', leave);
      area.removeEventListener('click', open);
      leave();
      // Safari holds on to a canvas's memory until it is told to let go.
      sprites.forEach((s) => (s.art.width = 0));
    };
  }, [vw, vh, centreY, cameraW, cameraH, headerTop, buttonTop, visibleH, zoom, progress, settled, navigate]);

  return (
    <Box aria-hidden="true" position="absolute" inset={0} zIndex={1} pointerEvents="none">
      <canvas ref={canvasRef} data-hero-prints style={{ width: '100%', height: '100%', display: 'block' }} />
      {/* They dissolve into the page below instead of being sliced by its edge. */}
      <Box position="absolute" left={0} right={0} bottom={0} h={{ base: '70px', md: '130px' }} bg="linear-gradient(rgba(255,255,255,0), white)" />
    </Box>
  );
};

export default HeroPrints;
