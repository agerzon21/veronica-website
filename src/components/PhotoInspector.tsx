import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Flex, Text } from '@chakra-ui/react';
import { CloseIcon } from '@chakra-ui/icons';
import { m } from 'framer-motion';
import { prefersReducedMotion } from '../utils/motion';

/**
 * The photo page's full-screen view (2026-12-17).
 *
 * It opens with the whole photograph FITTED to the window on a warm espresso
 * ground, and zooms only when asked: the wheel or a pinch between fit and 4x,
 * a double-click or double-tap to go to 2.5x at that point and back, a drag
 * to look around once zoomed. The old view drew the original at its natural
 * size, so a 3000px file opened as a close-up of whatever sat in its middle.
 *
 * One <img>, the original file, sized to the fitted box and scaled with a
 * transform. iOS stops decoding images under memory pressure, so nothing
 * else is loaded while this is open.
 */
interface Props {
  src: string;
  alt: string;
  /** The photograph's own size, for the fitted box before the file arrives. */
  width: number | null;
  height: number | null;
  /** A line over the photo, e.g. the issue and the title. */
  caption?: string;
  onClose: () => void;
}

const GROUND = '#14110e';
const MAX = 4;
const DOUBLE = 2.5;

type View = { s: number; x: number; y: number };
const FIT: View = { s: 1, x: 0, y: 0 };

export default function PhotoInspector({ src, alt, width, height, caption, onClose }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(FIT);
  const viewRef = useRef(view);
  viewRef.current = view;
  // True while a finger or the mouse is moving the photograph, so it follows
  // without lag; a double-click or a button eases instead.
  const [live, setLive] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(
    width && height ? { w: width, h: height } : null,
  );
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [touch, setTouch] = useState(false);
  const reduced = prefersReducedMotion();

  // The fitted size: the whole photograph inside the stage, never enlarged
  // past its own pixels.
  const measure = useCallback(() => {
    const st = stageRef.current;
    if (!st || !natural) return;
    const r = st.getBoundingClientRect();
    const k = Math.min(r.width / natural.w, r.height / natural.h, 1);
    setBox({ w: Math.round(natural.w * k), h: Math.round(natural.h * k) });
  }, [natural]);

  useLayoutEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  useEffect(() => {
    setTouch(window.matchMedia('(hover: none)').matches);
    const prev = document.activeElement as HTMLElement | null;
    // Focus goes into the dialog itself, so Tab reaches the close button next
    // and no focus ring sits on it the moment the view opens.
    dialogRef.current?.focus({ preventScroll: true });
    const html = document.documentElement;
    const was = { body: document.body.style.overflow, html: html.style.overflow };
    document.body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = was.body;
      html.style.overflow = was.html;
      prev?.focus?.({ preventScroll: true });
    };
  }, []);

  /** Keep the photograph covering the stage on every side it is bigger than. */
  const clamp = useCallback(
    (v: View): View => {
      const st = stageRef.current;
      if (!st || !box) return v;
      const s = Math.min(MAX, Math.max(1, v.s));
      const r = st.getBoundingClientRect();
      const mx = Math.max(0, (box.w * s - r.width) / 2);
      const my = Math.max(0, (box.h * s - r.height) / 2);
      return { s, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
    },
    [box],
  );

  /** Zoom to `s`, keeping the point under (cx, cy) where it is. */
  const zoomAt = useCallback(
    (s: number, cx: number, cy: number) => {
      const st = stageRef.current;
      if (!st) return;
      const r = st.getBoundingClientRect();
      const px = cx - (r.left + r.width / 2);
      const py = cy - (r.top + r.height / 2);
      const v = viewRef.current;
      const t = Math.min(MAX, Math.max(1, s)) / v.s;
      setView(clamp({ s: v.s * t, x: px - (px - v.x) * t, y: py - (py - v.y) * t }));
    },
    [clamp],
  );

  const toggleAt = useCallback(
    (cx: number, cy: number) => {
      setLive(false);
      if (viewRef.current.s > 1.05) setView(FIT);
      else zoomAt(DOUBLE, cx, cy);
    },
    [zoomAt],
  );

  // Esc closes; + and - zoom about the middle; 0 fits.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      const st = stageRef.current;
      if (!st) return;
      const r = st.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (e.key === '+' || e.key === '=') { setLive(false); zoomAt(viewRef.current.s * 1.5, cx, cy); }
      if (e.key === '-') { setLive(false); zoomAt(viewRef.current.s / 1.5, cx, cy); }
      if (e.key === '0') { setLive(false); setView(FIT); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, zoomAt]);

  // The wheel, and a trackpad pinch (which arrives as a wheel with ctrlKey).
  // Not passive, so the page underneath does not scroll.
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    let idle: number | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
      setLive(true);
      zoomAt(viewRef.current.s * k, e.clientX, e.clientY);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => setLive(false), 120);
    };
    // Safari's own pinch gesture would zoom the whole page.
    const stop = (e: Event) => e.preventDefault();
    st.addEventListener('wheel', onWheel, { passive: false });
    st.addEventListener('gesturestart', stop);
    return () => {
      st.removeEventListener('wheel', onWheel);
      st.removeEventListener('gesturestart', stop);
      window.clearTimeout(idle);
    };
  }, [zoomAt]);

  // Pointers: one moves the zoomed photograph, two pinch. A tap on the dark
  // ground closes; two quick taps on the photograph zoom.
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, pinch: 0, pinched: false, t: 0, onPhoto: false });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  // Some touch browsers also send a dblclick after two taps; the taps already
  // toggled, so that one is ignored.
  const lastType = useRef('mouse');

  const onPhoto = (x: number, y: number) => {
    const r = imgRef.current?.getBoundingClientRect();
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    lastType.current = e.pointerType;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 1) {
      gesture.current = { moved: 0, pinch: 0, pinched: false, t: Date.now(), onPhoto: onPhoto(e.clientX, e.clientY) };
    } else if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.current.pinched = true;
    }
    setLive(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pts.current.set(e.pointerId, cur);
    if (pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.pinch > 0) {
        zoomAt(viewRef.current.s * (d / gesture.current.pinch), (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      gesture.current.pinch = d;
      return;
    }
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    const v = viewRef.current;
    if (v.s > 1) setView(clamp({ ...v, x: v.x + dx, y: v.y + dy }));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    if (pts.current.size > 0) {
      gesture.current.pinch = 0;
      return;
    }
    setLive(false);
    const g = gesture.current;
    if (g.pinched || g.moved > 8 || Date.now() - g.t > 400) return;
    // A tap.
    if (e.pointerType !== 'mouse') {
      const now = Date.now();
      const l = lastTap.current;
      if (now - l.t < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 40) {
        lastTap.current = { t: 0, x: 0, y: 0 };
        toggleAt(e.clientX, e.clientY);
        return;
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    }
    if (!g.onPhoto && viewRef.current.s <= 1.01) {
      // Wait out a possible second tap before closing on a touch screen.
      if (e.pointerType === 'mouse') onClose();
      else window.setTimeout(() => { if (lastTap.current.t !== 0 && Date.now() - lastTap.current.t >= 300) onClose(); }, 330);
    }
  };

  const zoomed = view.s > 1.01;
  const ease = live || reduced ? 'none' : 'transform 0.32s cubic-bezier(.2,.7,.2,1)';

  return (
    <m.div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={caption ? `${caption}, full screen` : 'Photograph, full screen'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.25 }}
      style={{ position: 'fixed', inset: 0, zIndex: 2100, background: GROUND, color: 'white', outline: 'none' }}
      data-testid="photo-inspector"
    >
      {/* The stage: the space the photograph is fitted into. */}
      <Box
        ref={stageRef}
        position="absolute"
        top={{ base: '56px', md: '68px' }}
        bottom={{ base: '64px', md: '72px' }}
        left={{ base: '10px', md: '48px' }}
        right={{ base: '10px', md: '48px' }}
        display="flex"
        alignItems="center"
        justifyContent="center"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => { if (lastType.current === 'mouse') toggleAt(e.clientX, e.clientY); }}
        cursor={zoomed ? (live ? 'grabbing' : 'grab') : 'zoom-in'}
        sx={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          draggable={false}
          onLoad={(e) => {
            if (!natural) {
              const i = e.currentTarget;
              setNatural({ w: i.naturalWidth, h: i.naturalHeight });
            }
          }}
          style={{
            display: 'block',
            flex: 'none',
            width: box ? `${box.w}px` : 'auto',
            height: box ? `${box.h}px` : 'auto',
            maxWidth: box ? 'none' : '100%',
            maxHeight: box ? 'none' : '100%',
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`,
            transformOrigin: '50% 50%',
            transition: ease,
            pointerEvents: 'none',
            boxShadow: zoomed ? 'none' : '0 30px 80px -30px rgba(0,0,0,.8)',
          }}
        />
      </Box>

      {/* Top: what this is, and the way out. Solid, never blurred. */}
      <Flex
        position="absolute"
        top={0}
        left={0}
        right={0}
        h={{ base: '56px', md: '68px' }}
        px={{ base: 4, md: 12 }}
        align="center"
        justify="space-between"
        gap={4}
        pointerEvents="none"
      >
        <Text
          fontSize="10px"
          letterSpacing="0.26em"
          textTransform="uppercase"
          color="rgba(244,240,233,.62)"
          // Zoomed, the photograph runs under this line; it steps aside.
          opacity={zoomed ? 0 : 1}
          transition="opacity .25s"
          noOfLines={1}
          minW={0}
        >
          {caption}
        </Text>
        <Flex
          as="button"
          type="button"
          aria-label="Close full screen"
          onClick={onClose}
          pointerEvents="auto"
          flex="none"
          align="center"
          justify="center"
          w="42px"
          h="42px"
          borderRadius="full"
          bg="#2a241e"
          border="1px solid rgba(244,240,233,.2)"
          color="rgba(244,240,233,.9)"
          transition="border-color .2s, color .2s"
          _hover={{ color: 'white', borderColor: 'brand.accent' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '2px' }}
        >
          <CloseIcon boxSize="11px" />
        </Flex>
      </Flex>

      {/* Bottom: how to zoom, or the way back to the whole photograph. */}
      <Flex
        position="absolute"
        left={0}
        right={0}
        bottom={0}
        h={{ base: '64px', md: '72px' }}
        align="center"
        justify="center"
        pb="env(safe-area-inset-bottom, 0px)"
        pointerEvents="none"
      >
        {zoomed ? (
          <Flex
            as="button"
            type="button"
            onClick={() => { setLive(false); setView(FIT); }}
            pointerEvents="auto"
            align="center"
            gap={3}
            px={5}
            h="38px"
            borderRadius="full"
            bg="#2a241e"
            border="1px solid rgba(244,240,233,.2)"
            fontSize="10px"
            letterSpacing="0.24em"
            textTransform="uppercase"
            color="rgba(244,240,233,.9)"
            _hover={{ borderColor: 'brand.accent' }}
          >
            Whole photograph
            <Box as="span" color="brand.accent" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {view.s.toFixed(1)}x
            </Box>
          </Flex>
        ) : (
          <Text fontSize="10px" letterSpacing="0.24em" textTransform="uppercase" color="rgba(244,240,233,.5)">
            {touch ? 'Pinch or double-tap to zoom' : 'Scroll or pinch to zoom, double-click for a closer look'}
          </Text>
        )}
      </Flex>
    </m.div>
  );
}
