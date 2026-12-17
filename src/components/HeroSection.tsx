import React, { useRef, useState, useEffect } from 'react';
import { Box, VStack, Text, Image } from '@chakra-ui/react';
import { m, useScroll, useTransform, useSpring, MotionValue } from 'framer-motion';
import { Link as RouterLink } from 'react-router-dom';
import ImageCarousel from './ImageCarousel';
import PageHeader from './ui/PageHeader';
// The fixed public navbar's height, from the file that is kept true. The local
// NAVBAR_HEIGHT below agrees with it today and is used for the LAYOUT budget;
// this one is used to offset a programmatic scroll, where being wrong is
// visible. Measured across 691 widths: the rendered navbar is 68px at 320 and
// 70px at exactly 992, never more than this.
import { SITE_HEADER_H } from './siteHeader';
import { prefersReducedMotion, scrollBehavior } from '../utils/motion';
// The scroll-hint dot and its glow are plain framer-motion inline styles, not
// Chakra props, so they can't resolve a theme token by name. Importing the raw
// palette keeps them on the same source of truth as everything else.
import { brand } from '../theme';

const MotionBox = m(Box);

interface HeroSectionProps {
  images: Array<{
    url: string;
    position?: string;
    mobileUrl?: string;
    mobilePosition?: string;
    /** Excluded from the carousel on mobile viewports. */
    mobileSkip?: boolean;
    /** Excluded from the carousel on desktop viewports. */
    desktopSkip?: boolean;
  }>;
}

const ViewfinderCorner: React.FC<{
  corner: 'tl' | 'tr' | 'bl' | 'br';
  opacity: MotionValue<number>;
}> = ({ corner, opacity }) => {
  // Bottom corners sit ~110px up on mobile so they clear iOS Safari and
  // Chrome's bottom toolbar (~50-90px) when chrome is visible. Sticky inner
  // is sized to 100lvh (chrome-hidden viewport), so anything measured from
  // its bottom lands BEHIND the chrome bar when chrome is showing
  // pushing them up gets them back into the visible viewport.
  // borderColor is declared AFTER the shorthands so it wins over the
  // currentColor the shorthand would otherwise imply. Only the two sides that
  // were given a width/style actually paint.
  const positions: Record<typeof corner, any> = {
    tl: { top: '110px', left: { base: '24px', md: '40px' }, borderTop: '1px solid', borderLeft: '1px solid', borderColor: 'brand.accent' },
    tr: { top: '110px', right: { base: '24px', md: '40px' }, borderTop: '1px solid', borderRight: '1px solid', borderColor: 'brand.accent' },
    bl: { bottom: { base: '110px', md: '40px' }, left: { base: '24px', md: '40px' }, borderBottom: '1px solid', borderLeft: '1px solid', borderColor: 'brand.accent' },
    br: { bottom: { base: '110px', md: '40px' }, right: { base: '24px', md: '40px' }, borderBottom: '1px solid', borderRight: '1px solid', borderColor: 'brand.accent' },
  };
  return (
    <MotionBox
      position="absolute"
      width="48px"
      height="48px"
      pointerEvents="none"
      zIndex={6}
      style={{ opacity }}
      {...positions[corner]}
    />
  );
};

// Filename is versioned (_v2) so renaming the file when we swap in a new
// camera image bypasses every browser + CDN cache automatically. Path
// changes => fresh fetch, no manual cache-clear required by visitors.
const CAMERA_IMAGE_SRC = '/assets/images/eos_r6_mark_ii_body_v2.webp';

// Camera image (trimmed of transparent padding) is 1135x833, aspect ~1.363.
// LCD_BOUNDS are percentages of the camera *container* (which matches the
// image aspect), so they correspond directly to LCD pixel coordinates in
// the image. Both sets eyeballed against the actual image; lcdCenterOf
// further down derives the scroll-start centering offset directly from
// these so the LCD lands at viewport center at scroll 0 automatically.
const CAMERA_IMG_W = 1135;
const CAMERA_IMG_H = 833;

const LCD_BOUNDS = {
  desktop: { left: 12, top: 45.5, width: 49, height: 50 },
  mobile: { left: 47, top: 41.5, width: 36, height: 37 },
};

const lcdCenterOf = (b: { left: number; top: number; width: number; height: number }) => ({
  x: b.left + b.width / 2,
  y: b.top + b.height / 2,
});

// Final on-screen camera widths, the camera shrinks DOWN to this size at scroll
// end. Capped per orientation, lower-bounded so it stays recognizable.
const FINAL_WIDTH_LANDSCAPE_MAX = 540;
const FINAL_WIDTH_PORTRAIT_MAX = 320;
const FINAL_WIDTH_MIN = 200;

// If full layout (footer inside sticky) would force the camera below this
// height, drop into "extracted footer" mode: footer is hoisted to live just
// below the sticky viewport so the user can reveal it by continuing to scroll.
// Camera then only has to share space with the header above it.
const MIN_FULL_LAYOUT_CAMERA_HEIGHT = 120;

// Cap natural size so we don't allocate absurd GPU memory on 4K monitors.
const MAX_NATURAL_WIDTH = 6000;
// But never below what it takes to fill the screen. At 6000 the LCD is 2940px
// wide, so on a 3440px ultrawide the opening photo stopped short and the grey
// camera body showed down both sides. 1.14 is just under the overshoot the cap
// already gives a 2560px monitor, so nothing at or below that width changes.
const MIN_LCD_OVERSHOOT = 1.14;

// Vertical layout budget. The fixed Navbar overlays the top of the viewport, so
// HEADER_RESERVED has to include its height plus the hero header content plus a
// small visual buffer. FOOTER_RESERVED only includes the footer content + a
// buffer to the viewport bottom. SAFE_BUFFER sits between navbar/header and
// footer/viewport-bottom, what reads as "breathing room", not whitespace.
const NAVBAR_HEIGHT = 72;
const SAFE_BUFFER = 16;
const CAMERA_GAP = 24;
// The footer sits FURTHER from the camera than the header does. With the
// stats row gone the footer is a single button, and 24px under the body
// made it look welded to the camera. 88 left it adrift, so 64. The budget
// below reserves this instead of a second CAMERA_GAP, so the camera never
// grows into it.
const FOOTER_GAP = 64;
// Portrait phones get a tighter gap AND a reserved strip at the bottom of the
// viewport. The sticky inner is sized to 100lvh, the CHROME-HIDDEN viewport
// so anything positioned near its bottom edge sits BEHIND iOS Safari's and
// Chrome's toolbar whenever that toolbar is showing. The CTA was landing at
// roughly lvh-32, i.e. fully underneath a ~90px bar. Reserving the strip pulls
// the whole stack up into the always-visible part of the screen; the camera
// gives up the difference, which is the right trade for a CTA you can see.
// Desktop has no chrome bar, so both stay at zero / 64 there.
const FOOTER_GAP_PORTRAIT = 56;
// Strip reserved at the bottom of the viewport, BELOW the CTA. The CTA is
// anchored to the camera's centre and the scroll cue to the viewport bottom,
// so the space between them is only ever what is left over, reserve nothing
// and they collide, which is exactly what desktop was doing.
//
// Phones need more of it because the sticky is sized to 100lvh (the
// chrome-hidden viewport), so the bottom ~90px can sit behind Safari's
// toolbar and the cue has to clear that as well as the CTA.
//
// Desktop has no toolbar, so this is purely the cue's own room: the 40px ring
// at 28px from the bottom, plus air above it.
// MEASURED DOWN FROM 140 on 2026-09-29, against the owner's own phones.
//
// This reserve decides extractFooter as well as the camera's size:
// fullAvailableH = vh - 528 - R, and below 120 the footer leaves the sticky
// and Book a Session goes under the fold. At 140 the threshold sits at svh
// 648, and a 13 mini in Chrome measures svh 634, so on that phone the call to
// action was not on the screen at all. At 104 the threshold is 612 and all
// five measured device and browser pairs land in the full layout with an
// identical 33px above the eyebrow and 118px below the CTA.
//
// It is also no longer doing a job the composition does: the anchors and the
// ring below are in the svh frame now, so the toolbar is already excluded and
// this is just the cue's own room, which is what DESKTOP_CUE_RESERVE has
// always been. The two numbers agreeing is the point.
const MOBILE_CHROME_RESERVE = 104;
const DESKTOP_CUE_RESERVE = 104;

// On a SHORT phone both of those gaps tighten, and the camera gets the room:
// an iPhone mini had 137px of camera under 160px of air, and a 568px screen
// had no button on it at all. 76 still clears the cue's 40px ring at 28.
const SHORT_PHONE_H = 640;
const FULL_PHONE_H = 760;
// Small because the upright camera's box already carries about 13% of empty
// space under the body, which is the gap you actually see.
const FOOTER_GAP_SHORT = 4;
const CHROME_RESERVE_SHORT = 76;
const byPhoneHeight = (vh: number, short: number, full: number) =>
  Math.round(short + (full - short) * Math.min(1, Math.max(0, (vh - SHORT_PHONE_H) / (FULL_PHONE_H - SHORT_PHONE_H))));

// The hero header is now the shared PageHeader (eyebrow → 40px rule →
// pageTitle h1). pageTitle is 36 / 52 / 68px against the old hand-rolled
// 18 / 24 / 30px, and it wraps to two lines inside PageHeader's 18ch measure,
// so the reservation can no longer be one number, it has to step with
// Chakra's md (48em) and lg (62em) breakpoints the way the type does.
// Each value = eyebrow (16 / 18) + rule (1) + two title lines + the two VStack
// gaps (16 base / 20 md+), plus a couple of px of slack.
const HEADER_CONTENT_BASE = 125;
const HEADER_CONTENT_MD = 169;
const HEADER_CONTENT_LG = 202;

/**
 * 100svh and 100lvh, measured off a probe.
 *
 * Almost everything that needs these uses the CSS units directly, in the
 * render, where they stay live. This reads them in JS for the two jobs CSS
 * cannot do: the layout BUDGETS below, which are arithmetic, and the camera's
 * settled offset, which is a framer-motion transform in percent.
 *
 * svh is the viewport WITH the browser's chrome showing: the part of the
 * screen a phone can always see. It is a constant per device, which is the
 * property that matters here, because window.innerHeight is not: on iOS Safari
 * it returns 812 when the toolbar is hidden and 724 when it is showing, and
 * the hero read whichever one happened to be true at mount and then kept it.
 * Load the page scrolled, get 812, and the whole composition is budgeted for a
 * screen 88px taller than the one holding it, which puts Book a Session behind
 * the toolbar. That is the missing call to action on an iPhone 13 mini.
 *
 * There is no JS property for svh, so it is measured off a probe. The rect of
 * a visibility:hidden element is still reported, so the probe never paints.
 */
const measureViewportUnit = (unit: 'svh' | 'lvh'): number | null => {
  if (typeof document === 'undefined' || !document.body) return null;
  try {
    if (!window.CSS?.supports?.('height', `100${unit}`)) return null;
    const probe = document.createElement('div');
    probe.style.cssText =
      `position:absolute;top:0;left:0;width:0;height:100${unit};visibility:hidden;pointer-events:none`;
    document.body.appendChild(probe);
    const h = probe.getBoundingClientRect().height;
    probe.remove();
    return h > 0 ? Math.round(h) : null;
  } catch {
    return null;
  }
};

/**
 * The browser's chrome, which is `lvh - svh` by definition.
 *
 * The sticky below is sized in `lvh` and the composition is laid out in `svh`,
 * so this is the distance between the two frames. Everything that CAN be
 * expressed in CSS uses the units directly and never reads this; the one thing
 * that cannot is the camera's settled offset, because that is a framer-motion
 * transform in PERCENT of the camera's own natural height, and a CSS unit does
 * not reach inside it.
 *
 * On a desktop, and anywhere the units are unsupported, this is zero and every
 * expression downstream collapses to exactly what shipped before.
 *
 * It is computed here, from the two probes layoutViewport already takes,
 * rather than in a helper of its own: a separate measureChrome() re-measured
 * svh a second time, which made three forced layouts per resize where there
 * used to be one, on the page that owns the site's LCP.
 */
const chromeOf = (svh: number | null, lvh: number | null): number =>
  svh == null || lvh == null ? 0 : Math.max(0, lvh - svh);

/**
 * The viewport the hero lays itself out against.
 *
 * It has to be the viewport CSS is using, and window.innerWidth/innerHeight
 * are not always that. On iOS Safari, and only there, those two report the
 * VISUAL viewport: pinch out to half and a script is told the screen is 860
 * wide and 1680 tall, while every media query in the theme, and every lvh and
 * svh in this file, is still answering 430 and 932.
 *
 * The hero then recomputed its whole composition against a viewport that does
 * not exist. Measured on an iPhone 15 Pro Max, pinching to 0.5 moved the
 * eyebrow from 123px down the screen to 61px, up underneath the fixed navbar,
 * and pushed Book a Session from 632px to 726px. A pinch is supposed to make
 * the picture smaller. It is not supposed to re-lay out the page.
 *
 * Multiplying by the pinch scale undoes exactly that, and nothing else. At
 * scale 1, which is every desktop and every phone that is not mid-pinch, this
 * is the identity.
 *
 * This predates the number rail. The same measurements on 948c491, the commit
 * before any of that work, are identical to the digit.
 */
const layoutViewport = (): { vw: number; vh: number; chrome: number } => {
  const scale = (typeof window !== 'undefined' && window.visualViewport?.scale) || 1;
  // svh first, and innerHeight only where the unit is unsupported. On a
  // desktop the two are the same number, so nothing there changes.
  //
  // Both probes are taken ONCE, here, and the chrome is derived from them, so
  // this costs two forced layouts rather than three and svh cannot disagree
  // with itself between two reads in the same tick.
  const svh = measureViewportUnit('svh');
  const lvh = measureViewportUnit('lvh');
  return {
    vw: Math.round(window.innerWidth * scale),
    vh: svh ?? Math.round(window.innerHeight * scale),
    chrome: chromeOf(svh, lvh),
  };
};

const headerContentFor = (vw: number) =>
  vw >= 992 ? HEADER_CONTENT_LG : vw >= 768 ? HEADER_CONTENT_MD : HEADER_CONTENT_BASE;

/**
 * Book a Session is a shutter release: the round button you press to take the
 * picture, in a pill with the words beside it. It replaced the gold focus
 * corners (2026-12-17), which read as a caption rather than something to press.
 * Under the pointer the gold spreads out of the shutter and fills the pill; on
 * a press, and once by itself as the camera settles, the shutter clicks.
 */
const SHUTTER = 50;
const SHUTTER_INSET = 8;
const SHUTTER_OPEN = {
  color: 'white',
  '& .shutter-fill': { transform: 'scale(13)' },
  '& .shutter-ring': { borderColor: 'white' },
  '& .shutter-disc': { background: 'white', transform: 'scale(0.82)' },
};

/** A flick arriving faster than this (px per ms) is caught. Slower ones stop themselves. */
const HOLD_SPEED = 0.9;
const HOLD_MIN_MS = 700;
const HOLD_MAX_MS = 1300;

/**
 * Catches a fast scroll at the moment the hero has settled, so one hard flick
 * no longer carries straight past the title and the button.
 *
 * WHY IT CANNOT BE SEEN. From that point the hero is pinned and still for
 * another STABLE_SCROLL_VH of scrolling, so wherever in that stretch the flick
 * is caught, the screen looks the same. Nothing jumps; the page just stops
 * running for a moment. The browser's own scroll snapping was tried first:
 * Chrome lets a hard fling sail over it.
 *
 * Only the visitor's own wheel or finger is ever held, never a jump the page
 * makes itself (going back to a saved position), and only on the way DOWN. It
 * arms again once they return to the top of the hero.
 */
function useHoldAt(stopRef: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const root = document.documentElement;
    let armed = false;
    let lastY = window.scrollY;
    let lastT = performance.now();
    let inputAt = -Infinity;
    let release: (() => void) | null = null;

    const hold = (y: number) => {
      const began = performance.now();
      const touch = window.matchMedia('(hover: none)').matches;
      let quietSince = began;
      let lastDelta = Infinity;
      let frame = 0;
      const block = (e: Event) => {
        if (e.cancelable) e.preventDefault();
        if (!(e instanceof WheelEvent)) return;
        const delta = Math.abs(e.deltaY);
        // A trackpad's leftover momentum only ever fades. One that grows again
        // is a new push, and a new push is let through.
        if (delta > lastDelta * 1.6 && delta > 24 && performance.now() - began > 300) release?.();
        lastDelta = delta;
        quietSince = performance.now();
      };
      // Taking the overflow away is what ends a phone's momentum. Not on a
      // computer, where it would also take the scrollbar and shift the page.
      const prior = root.style.overflow;
      if (touch) root.style.overflow = 'hidden';
      const pin = () => {
        const now = performance.now();
        if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
        const done = now - began > HOLD_MIN_MS && (touch || now - quietSince > 120);
        if (done || now - began > HOLD_MAX_MS) release?.();
        else frame = requestAnimationFrame(pin);
      };
      release = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('wheel', block);
        window.removeEventListener('touchmove', block);
        if (touch) root.style.overflow = prior;
        release = null;
      };
      window.addEventListener('wheel', block, { passive: false });
      window.addEventListener('touchmove', block, { passive: false });
      pin();
    };

    const onInput = () => {
      inputAt = performance.now();
    };
    const onScroll = () => {
      const y = window.scrollY;
      const now = performance.now();
      const speed = (y - lastY) / Math.max(1, now - lastT);
      lastY = y;
      lastT = now;
      const el = stopRef.current;
      if (!el || release) return;
      const past = -el.getBoundingClientRect().top;
      if (past < -window.innerHeight * 0.6) armed = true;
      else if (armed && past >= 0) {
        armed = false;
        // How much further the hero stays still from here.
        const still = el.offsetHeight;
        if (speed > HOLD_SPEED && now - inputAt < 2500 && past < still + window.innerHeight * 0.5) {
          hold(y - past + Math.min(past, still * 0.6));
        }
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onInput, { passive: true });
    window.addEventListener('touchmove', onInput, { passive: true });
    window.addEventListener('touchend', onInput, { passive: true });
    return () => {
      release?.();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onInput);
      window.removeEventListener('touchmove', onInput);
      window.removeEventListener('touchend', onInput);
    };
  }, [stopRef]);
}

// Just the CTA now that the stats row lives on the About page. Raised from 64
// when the CTA grew to a 68px pill, and this number is what stops the camera
// growing into it.
const FOOTER_CONTENT = 84;
const FOOTER_RESERVED = FOOTER_CONTENT + SAFE_BUFFER;

// CameraBody rendered at a configurable CSS-natural width (passed in as px).
// The parent animates CSS transform scale DOWN from 1 → finalScale to shrink it.
// Critical for iOS Safari: it rasterizes elements at their CSS-natural size, and
// bitmap-DOWNSCALING is sharp while bitmap-UPSCALING (the old approach) is blurry.
const CameraBody = React.forwardRef<
  HTMLDivElement,
  { children: React.ReactNode; isPortrait: boolean; width: number }
>(({ children, isPortrait, width }, ref) => {
  const bounds = isPortrait ? LCD_BOUNDS.mobile : LCD_BOUNDS.desktop;
  // LCD width in CSS pixels at the natural camera size. We derive the LCD
  // corner radius + bezel shadow size from this so the effects scale with
  // the camera, meaningful at scroll-end (small camera) and proportional
  // when the LCD covers the viewport at scroll-start.
  const lcdNaturalWidth = (width * bounds.width) / 100;
  const lcdRadius = Math.round(lcdNaturalWidth * 0.035); // ~3.5% of LCD width
  const bezelBlur = Math.round(lcdNaturalWidth * 0.05);
  const bezelSpread = Math.round(lcdNaturalWidth * 0.012);
  return (
    <Box
      ref={ref}
      position="relative"
      style={{
        width,
        // Match the camera image aspect exactly so it fills the box with no
        // letterboxing. Portrait orientation swaps width/height because the
        // image is rotated -90° inside.
        aspectRatio: isPortrait
          ? `${CAMERA_IMG_H} / ${CAMERA_IMG_W}`
          : `${CAMERA_IMG_W} / ${CAMERA_IMG_H}`,
      }}
    >
      <Image
        src={CAMERA_IMAGE_SRC}
        alt="Canon EOS R6 camera back"
        htmlWidth={CAMERA_IMG_W}
        htmlHeight={CAMERA_IMG_H}
        decoding="sync"
        fetchPriority="high"
        position="absolute"
        top="50%"
        left="50%"
        width={isPortrait ? '125%' : '100%'}
        height={isPortrait ? '80%' : '100%'}
        objectFit="contain"
        transform={isPortrait ? 'translate(-50%, -50%) rotate(-90deg)' : 'translate(-50%, -50%)'}
        draggable={false}
        userSelect="none"
        sx={{ imageRendering: 'high-quality' }}
      />
      <Box
        position="absolute"
        left={`${bounds.left}%`}
        top={`${bounds.top}%`}
        width={`${bounds.width}%`}
        height={`${bounds.height}%`}
        overflow="hidden"
        // borderRadius scales with the LCD size so the curve is visibly
        // rounded at the small final state (where it really sells the
        // "this is an LCD" read) AND naturally proportional when the LCD
        // fills the viewport. Without this it looked photoshopped, hard
        // 90° corners on a screen that should have a small bezel curve.
        style={{ borderRadius: `${lcdRadius}px` }}
        // Inset shadow gives the LCD a recessed bezel, the photo reads
        // as "behind glass" instead of pasted on. Blur + spread also scale
        // with LCD size so the bezel weight stays visually consistent
        // regardless of how zoomed-in or zoomed-out the camera is.
        boxShadow={`inset 0 0 ${bezelBlur}px ${bezelSpread}px rgba(0, 0, 0, 0.55), inset 0 0 0 ${Math.max(1, Math.round(lcdNaturalWidth * 0.003))}px rgba(0, 0, 0, 0.4)`}
      >
        {children}
        {/* Glass reflection: subtle diagonal sheen for the LCD-screen-like
            highlight. Pointer-events:none so it never blocks carousel taps. */}
        <Box
          position="absolute"
          inset={0}
          pointerEvents="none"
          zIndex={2}
          background="linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.02) 20%, transparent 42%, transparent 62%, rgba(0,0,0,0.07) 100%)"
        />
        {/* Vignette: very subtle darkening toward the edges so the photo
            doesn't hit the bezel at full brightness, same trick real
            LCDs have because of the polarizer + glass at the edges. */}
        <Box
          position="absolute"
          inset={0}
          pointerEvents="none"
          zIndex={3}
          background="radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.10) 92%, rgba(0,0,0,0.22) 100%)"
        />
      </Box>
    </Box>
  );
});
CameraBody.displayName = 'CameraBody';

// Computes the camera's natural CSS size (huge, fills viewport + 1.2× buffer
// so the LCD covers it at scroll start, allowing sharp iOS bitmap-downscaling)
// and its final shrunken size (fits within the viewport with room reserved for
// the header/footer). Orientation follows viewport aspect ratio, NOT a width
// breakpoint, so iPhone landscape uses the landscape camera at a size that
// fits, not a fixed 480px that dwarfs the 393px-tall viewport.
const computeCameraSize = (
  vw: number,
  vh: number,
): {
  natural: number;
  final: number;
  finalHeight: number;
  isPortrait: boolean;
  verticalShiftPx: number;
  extractFooter: boolean;
  footerGap: number;
} => {
  const isPortrait = vh > vw;
  // Phone-shaped viewports only. A landscape phone is already in extracted-
  // footer mode, and a desktop window has no browser chrome overlaying it.
  const isPhonePortrait = isPortrait && vw < 768;
  const footerGap = isPhonePortrait
    ? byPhoneHeight(vh, FOOTER_GAP_SHORT, FOOTER_GAP_PORTRAIT)
    : FOOTER_GAP;
  const chromeReserve = isPhonePortrait
    ? byPhoneHeight(vh, CHROME_RESERVE_SHORT, MOBILE_CHROME_RESERVE)
    : DESKTOP_CUE_RESERVE;
  const bounds = isPortrait ? LCD_BOUNDS.mobile : LCD_BOUNDS.desktop;
  // width / height of the camera box. Matches the image's own aspect so
  // everything (natural size, scale-down math, LCD bounds) lines up with
  // actual pixel positions in the camera image.
  const camAspect = isPortrait
    ? CAMERA_IMG_H / CAMERA_IMG_W
    : CAMERA_IMG_W / CAMERA_IMG_H;

  // Natural: large enough that the LCD covers the viewport with 20% overshoot.
  const camForVw = (vw * 100) / bounds.width;
  const camForVh = (vh * camAspect * 100) / bounds.height;
  const camToCover = Math.max(camForVw, camForVh);
  const natural = Math.max(
    Math.min(camToCover * 1.2, MAX_NATURAL_WIDTH),
    camToCover * MIN_LCD_OVERSHOOT,
  );

  const hPadding = isPortrait ? 20 : 48;
  const maxFinalW = isPortrait ? FINAL_WIDTH_PORTRAIT_MAX : FINAL_WIDTH_LANDSCAPE_MAX;
  const availableW = vw - 2 * hPadding;

  // Try the full layout first (header + camera + footer all inside sticky).
  // If the resulting camera would be cramped, switch to extracted-footer mode:
  // the camera only has to share the viewport with the header, and the footer
  // sits just below the sticky and is revealed by additional scroll.
  const headerReserved = NAVBAR_HEIGHT + SAFE_BUFFER + headerContentFor(vw);

  const fullAvailableH =
    vh - headerReserved - FOOTER_RESERVED - CAMERA_GAP - footerGap - chromeReserve;
  const extractFooter = fullAvailableH < MIN_FULL_LAYOUT_CAMERA_HEIGHT;

  const availableH = extractFooter
    ? vh - headerReserved - CAMERA_GAP - SAFE_BUFFER
    : fullAvailableH;
  /**
   * FINAL_WIDTH_MIN is a floor for how small the camera may LOOK, not a
   * licence to overflow the space it was given.
   *
   * It used to be applied last, as a plain max(), so on a short screen it won
   * against the height budget: an iPhone 13 mini has room for a 196px camera
   * and the floor made one 272px tall. The extra 76px came out of the bottom
   * of the composition, which is where Book a Session and the next-section
   * arrow live, and they went behind the browser's toolbar.
   *
   * So the floor is itself capped by the budget. On every screen with room for
   * it nothing changes (an iPhone 15 Pro Max and every desktop compute the
   * identical number either way); on the screens where it did not fit, the
   * camera now gives up the difference, which is the trade the owner asked
   * for: a smaller camera you can see all of, rather than a bigger one with
   * the button cut off.
   */
  const heightCap = availableH * camAspect;
  const fitted = Math.min(availableW, heightCap, maxFinalW);
  const final = Math.max(Math.min(FINAL_WIDTH_MIN, heightCap), fitted);
  const finalHeight = final / camAspect;

  // The fixed Navbar overlays the top NAVBAR_HEIGHT of the viewport. If the
  // camera centered at vh/2 would push the header up behind the navbar, shift
  // the whole stack DOWN until the header clears it. On tall viewports
  // (desktop) this stays 0 and the stack sits at the visual center.
  const minCameraCenterY = headerReserved + CAMERA_GAP + finalHeight / 2;
  const verticalShiftPx = Math.max(0, minCameraCenterY - vh / 2);

  return { natural, final, finalHeight, isPortrait, verticalShiftPx, extractFooter, footerGap };
};

const HeroSection: React.FC<HeroSectionProps> = ({ images }) => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress: rawProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
    layoutEffect: false,
  });

  // Spring-smooth the scroll progress that every camera animation reads.
  // Two jobs: (1) make scroll-driven animation values frame-aligned even
  // when scroll events fire at a coarser rate (iOS Safari), and (2)
  // *intentionally lag* the animation slightly behind raw scroll so the
  // visible animation tail extends past the moment the user's finger
  // stops moving. Lower stiffness = more lag = more visible animation on
  // fast flicks (where the raw scroll completes in 200ms but the spring
  // takes ~250ms more to finish catching up, half a second of visible
  // cinematic instead of a 200ms blur).
  const scrollYProgress = useSpring(rawProgress, {
    stiffness: 95,
    damping: 22,
    mass: 0.5,
    restDelta: 0.0003,
  });

  // Viewport state, captured ONCE on mount and only refreshed on a real
  // resize (orientation flip / window drag). Mobile browsers fire constant
  // `resize` events as the chrome bar retracts/extends during scroll; those
  // are ~80-150px height jitters that we *deliberately* ignore. The 200px
  // threshold below means anything smaller than that doesn't trigger a
  // recompute, which keeps the hero's CSS heights stable and stops the
  // page from re-laying out (and re-drawing the camera animation) every
  // time iOS Safari or Chrome decides to hide a URL bar.
  const [vp, setVp] = useState(() => {
    if (typeof window === 'undefined') return { vw: 1200, vh: 800, chrome: 0 };
    return layoutViewport();
  });
  useEffect(() => {
    let last = layoutViewport();
    const update = () => {
      // Measured ONCE per event and reused, rather than read again after the
      // guard: this handler runs on every chrome retract, so a second call
      // here doubled the forced layouts for nothing.
      const next = layoutViewport();
      // Real resize: width changed (window drag, orientation flip) OR the
      // height changed by more than 200px (only possible on orientation
      // flip, chrome bars are smaller than that). Below 200px = ignore.
      //
      // A pinch now produces no change in either number, so it cannot reach
      // this line at all, which is the point: the composition a visitor
      // pinched to look at is the composition that stays on screen.
      //
      // `chrome` rides along with it. It only changes on an orientation flip
      // (a landscape toolbar is not a portrait one), which always changes the
      // width and so always gets past this guard.
      if (next.vw === last.vw && Math.abs(next.vh - last.vh) < 200) return;
      last = next;
      setVp(next);
    };
    window.addEventListener('resize', update);
    // Safari fires resize on the VISUAL viewport too. Listening here as well
    // costs nothing (update is a no-op unless the layout viewport really
    // moved) and catches the one case window resize misses: a rotation
    // performed while the page is pinched.
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  const size = computeCameraSize(vp.vw, vp.vh);

  const bounds = size.isPortrait ? LCD_BOUNDS.mobile : LCD_BOUNDS.desktop;
  const lcdCenter = lcdCenterOf(bounds);
  const lcdOffsetX = 50 - lcdCenter.x;
  const lcdOffsetY = 50 - lcdCenter.y;
  const finalScale = size.final / size.natural;

  // CSS-pixel offsets that determine header/footer positions at scroll end.
  // anchorOffset places them CAMERA_GAP px outside the camera's final edges;
  // verticalShiftPx pushes both DOWN equally to clear the navbar overlay on
  // short viewports, header gap shrinks, footer gap grows by the same amount
  // so the two stay visually balanced around the (shifted) camera.
  const anchorOffset = size.finalHeight / 2 + CAMERA_GAP;
  const headerBottomOffset = anchorOffset - size.verticalShiftPx;
  const footerTopOffset = size.finalHeight / 2 + size.footerGap + size.verticalShiftPx;

  /**
   * REVERTED, 2026-09-29. The composition is back on 50% of the lvh sticky.
   *
   * Anchoring it to `svh` was correct on the device the complaint came from
   * (a 17 Pro Max) and WRONG on an iPhone 13 mini, where the eyebrow went
   * behind the navbar and the next-section ring landed on top of Book a
   * Session. It shipped because `svh` and `lvh` are identical in headless
   * Chrome, so the state the change exists for cannot be reproduced here at
   * all: every number behind it was emulated or derived, never measured on a
   * phone, and one real device broke it on the first try.
   *
   * `vp.chrome` is still measured and still returned, because whatever
   * replaces this needs it, but nothing reads it until that is built against
   * real device numbers rather than arithmetic.
   */

  /**
   * Half the browser's chrome, measured on real phones this time.
   *
   * MEASURED 2026-09-29 at /assets/viewport-probe.html, top level, on the
   * owner's own devices:
   *   13 mini Safari  svh 664  lvh 704  chrome  40
   *   13 mini Chrome  svh 634  lvh 742  chrome 108
   *   17 Pro Max Saf  svh 742  lvh 956  chrome 214
   *   17 Pro Max Chr  svh 766  lvh 874  chrome 108
   *   Pixel 8 Chrome  svh 784  lvh 840  chrome  56
   *
   * The sticky is 100lvh and its children hung off 50% of it, while every
   * budget in computeCameraSize is measured against svh. On a 17 Pro Max in
   * Safari that put 155px of air above the eyebrow against 29px under Book a
   * Session, which is the complaint to the pixel. Anchored to svh, all four
   * full-layout devices land on the same 48 above and 136 below.
   *
   * WORTH KNOWING about that 214: on a 17 Pro Max in Safari `lvh` reports 956,
   * the whole screen, while the largest viewport the page is ever given is
   * 847. `lvh` counts the strip under the Dynamic Island and the home
   * indicator, which a page can never occupy, so the bottom 109px of the
   * sticky is not merely hidden behind a toolbar, it is unreachable. Nothing
   * may be positioned from that edge and expected to be seen.
   */
  const chromeHalf = vp.chrome / 2;

  // Motion-y at scroll end translates the camera body to the composition's
  // centre: DOWN by verticalShiftPx to clear the navbar on a short viewport,
  // and UP by chromeHalf to land on svh/2 rather than lvh/2. Expressed as a
  // percentage of the natural element's height (framer-motion's % translation
  // is in unscaled CSS pixels, applied after scale, so this stays
  // geometrically correct at any finalScale).
  //
  // The camera's BOX stays on `top: 50%` of the lvh sticky and this term
  // carries it the rest of the way, which keeps the START of the cinematic
  // untouched: at scroll 0 the LCD is at natural size covering the screen,
  // and moving the box would have shifted that opening too.
  const naturalHeight =
    size.natural /
    (size.isPortrait ? CAMERA_IMG_H / CAMERA_IMG_W : CAMERA_IMG_W / CAMERA_IMG_H);
  const verticalShiftPct = ((size.verticalShiftPx - chromeHalf) * 100) / naturalHeight;

  // ─── SCROLL CHOREOGRAPHY ───
  // Animation window stretched so the cinematic feels deliberate rather
  // than rushed at any scroll speed. CAMERA_ZOOM_VH is the dominant
  // knob, it sets how many viewport-heights of scroll the camera takes
  // to fully zoom out. Bigger value = slower cinematic = more scroll
  // required. At 160vh on iPhone (~1280px), even a fast 1500-2000px
  // swipe spends close to a full second inside the animation.
  // TEXT_FADE_START_VH stays just behind the end of the camera zoom so
  // the header/footer fade in as the camera finishes settling, not
  // before. Tune this constant up further if it still feels rushed.
  const CAMERA_ZOOM_VH = 180;
  const TEXT_FADE_START_VH = 150;
  const TEXT_FADE_DURATION_VH = 60;
  // How long the settled camera, the title and the button then hold still.
  const STABLE_SCROLL_VH = 70;

  const ANIMATIONS_END_VH = Math.max(
    CAMERA_ZOOM_VH,
    TEXT_FADE_START_VH + TEXT_FADE_DURATION_VH,
  );
  const PINNED_SCROLL_VH = ANIMATIONS_END_VH + STABLE_SCROLL_VH;
  const SECTION_HEIGHT_VH = PINNED_SCROLL_VH + 100;
  const CAMERA_ZOOM_END = CAMERA_ZOOM_VH / PINNED_SCROLL_VH;
  const TEXT_FADE_START = TEXT_FADE_START_VH / PINNED_SCROLL_VH;
  const TEXT_FADE_END = (TEXT_FADE_START_VH + TEXT_FADE_DURATION_VH) / PINNED_SCROLL_VH;

  // Once the camera has settled the screen is completely still, and nothing
  // says the page continues, the hero still has STABLE_SCROLL_VH of pinned
  // scroll left, plus everything below it. This cue fades in exactly when the
  // animations finish and rides out with the sticky.
  const ANIMATIONS_SETTLED = ANIMATIONS_END_VH / PINNED_SCROLL_VH;

  /**
   * How far through the zoom-out we are, 0 to 1, for scale and offsets alike.
   *
   * NOT the scroll itself. Scale ran in a straight line from 1 to finalScale,
   * and a straight line looks like slow, slow, then a rush: halving something
   * already small takes a fraction of the distance. Here each bit of scroll
   * shrinks the camera by the same PROPORTION, which the eye reads as one even
   * glide, and it eases off as it arrives. Scale and offset stay tied together,
   * so the screen of the camera keeps to exactly the path it always had.
   */
  const zoom = useTransform(scrollYProgress, (v) => {
    const t = Math.min(1, Math.max(0, v / CAMERA_ZOOM_END));
    const eased = 1 - Math.pow(1 - t, 1.5);
    return (1 - Math.pow(finalScale, eased)) / (1 - finalScale);
  });

  // Scale animates DOWN from 1 (full natural size, LCD covers viewport) to
  // finalScale (camera at small final size). Direction is critical for iOS.
  const cameraScale = useTransform(zoom, [0, 1], [1, finalScale]);

  // Offset (% of own width / height): puts LCD at viewport center at start,
  // body-centered at end.
  const cameraOffsetX = useTransform(zoom, [0, 1], [`${lcdOffsetX}%`, '0%']);
  const cameraOffsetY = useTransform(zoom, [0, 1], [`${lcdOffsetY}%`, `${verticalShiftPct}%`]);

  useHoldAt(stopRef);

  // The shutter clicks once as everything lands: the camera's screen flashes
  // and the button below it presses itself.
  const [fired, setFired] = useState(false);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let timer: number | undefined;
    const stop = scrollYProgress.on('change', (v) => {
      if (v < ANIMATIONS_SETTLED * 0.98 || timer !== undefined) return;
      setFired(true);
      timer = window.setTimeout(() => setFired(false), 700);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [scrollYProgress, ANIMATIONS_SETTLED]);

  const cornerOpacity = useTransform(scrollYProgress, [0, 0.12], [1, 0]);
  const headerOpacity = useTransform(scrollYProgress, [TEXT_FADE_START, TEXT_FADE_END], [0, 1]);
  const headerY = useTransform(scrollYProgress, [TEXT_FADE_START, TEXT_FADE_END], [-30, 0]);
  const footerOpacity = useTransform(scrollYProgress, [TEXT_FADE_START, TEXT_FADE_END], [0, 1]);
  const footerY = useTransform(scrollYProgress, [TEXT_FADE_START, TEXT_FADE_END], [30, 0]);
  // Anything the scroll fades in has to stop taking taps while it is faded
  // OUT. The footer carries Book a Session, a 212x72 link to /contact, and at
  // scroll 0 it sat invisible in the middle-bottom of a phone screen and
  // happily swallowed taps. A real touch tap at (195, 702) on the home page
  // went to /contact with nothing on screen to explain why. That is the home
  // page half of "random pages, random actions take us to Contact"; the other
  // half was the closed mobile menu (see MobileNav).
  //
  // 0.2 rather than 0: by then the surface is plainly there to look at, and
  // because the fade and the 30px travel share one scroll range it is also
  // within a couple of dozen pixels of where it will settle. Nothing here
  // moves on a timer, only under the user's own scroll, so a control cannot
  // walk out from under a finger that is holding still.
  //
  // The revealed branch is '' (unset), not 'auto'. `pointer-events` inherits,
  // so a literal 'auto' would also punch back out of any ancestor that had
  // switched itself off, which is the exact mistake this pass removed from
  // CTAButton. Unsetting restores the default without claiming anything.
  const headerTaps = useTransform(headerOpacity, (v) => (v < 0.2 ? 'none' : ''));
  /**
   * 'auto', not ''. An empty string UNSETS the property, which makes it
   * inherit, and the wrapper below is now pointerEvents none so that nothing
   * decorative captures a tap. Inheriting from a 'none' parent would have
   * silently disabled the footer's own call to action.
   */
  const footerTaps = useTransform(footerOpacity, (v) => (v < 0.2 ? 'none' : 'auto'));
  const scrollHintOpacity = useTransform(scrollYProgress, [0, 0.05], [1, 0]);

  // Progress indicator visibility: fades in once the user has started
  // scrolling (so it doesn't sit empty at scroll 0), holds through the
  // cinematic, then fades out as the animation completes so it doesn't
  // linger over the rest of the page.
  const progressOpacity = useTransform(
    scrollYProgress,
    [0, 0.04, ANIMATIONS_SETTLED - 0.08, ANIMATIONS_SETTLED],
    [0, 1, 1, 0],
  );

  // Position of the moving thumb dot on the progress rail, tracks the
  // leading edge of the gold fill.
  const progressFill = useTransform(scrollYProgress, [0, ANIMATIONS_SETTLED], [0, 1]);
  const progressThumbTop = useTransform(progressFill, [0, 1], ['0%', '100%']);

  const nextCueOpacity = useTransform(
    scrollYProgress,
    [ANIMATIONS_SETTLED - 0.02, ANIMATIONS_SETTLED + 0.05],
    [0, 1],
  );
  const nextCueTaps = useTransform(nextCueOpacity, (v) => (v < 0.2 ? 'none' : ''));

  // Tapping the cue is the point of it on a phone, where there is no hover to
  // suggest it does anything.
  //
  // This used to subtract a viewport height, which lands on the last frame of
  // the PINNED range, where the sticky is still showing the settled camera.
  // The arrow therefore appeared to do nothing, or to snap back to the hero.
  //
  // The section's bottom edge is the top edge of what comes next, and the
  // navbar is FIXED over the top 72px of the screen, so landing on it exactly
  // parks "Where to Begin" underneath the header. Measured: the heading's box
  // lands at y=48 on a phone against a navbar that ends at 72, so all 11px of
  // it are hidden, and 8 of 11 on a desktop.
  //
  // SITE_HEADER_H rather than the local NAVBAR_HEIGHT: the two agree today,
  // but siteHeader.ts derives its number from the wordmark's own ceiling and
  // is the file kept true. The extra 16 is SAFE_BUFFER, this file's existing
  // name for the gap between fixed chrome and content, and it gives
  // HomeChapters back a sliver of the trailing white its own padding comment
  // says it means to share with the hero.
  //
  // scroll-margin-top on the section is the other way to do this, and it is
  // the wrong one here: nothing reaches that section by a hash (measured, zero
  // anchors on the homepage), this is a single programmatic call, and keeping
  // the offset in the caller means HomeChapters never has to know the navbar
  // exists.
  const scrollPastHero = () => {
    const el = sectionRef.current;
    if (!el) return;
    window.scrollTo({
      top: el.offsetTop + el.offsetHeight - SITE_HEADER_H - SAFE_BUFFER,
      behavior: scrollBehavior(),
    });
  };

  // The stats row moved to the About page's closing band: repeating
  // "Based in / Experience / Available" on the homepage AND there was
  // saying the same thing twice, and the zoom-out deserves to land on
  // one clear invitation rather than a table of facts.
  const footerContent = (
    <VStack spacing={0} align="center">
      <Box
        as={RouterLink}
        to="/contact"
        // No role here: a role="group" once stopped this being a link to
        // anything reading the accessibility tree.
        className={fired ? 'shutter-fired' : undefined}
        position="relative"
        display="inline-flex"
        alignItems="center"
        gap={4}
        p={`${SHUTTER_INSET}px`}
        pr={{ base: 7, md: 8 }}
        border="1px solid"
        borderColor="brand.accent"
        borderRadius="full"
        bg="white"
        overflow="hidden"
        color="gray.800"
        transition="color 0.35s ease"
        sx={{
          isolation: 'isolate',
          WebkitTapHighlightColor: 'transparent',
          '@keyframes shutterClick': {
            '0%, 100%': { transform: 'none' },
            '45%': { transform: 'scale(0.7)' },
          },
          '&.shutter-fired .shutter-disc': { animation: 'shutterClick 0.6s cubic-bezier(0.22, 1, 0.36, 1)' },
          '&:active, &:focus-visible': SHUTTER_OPEN,
          '@media (hover: hover)': { '&:hover': SHUTTER_OPEN },
        }}
      >
        {/* The gold, resting exactly behind the shutter until it spreads. */}
        <Box
          className="shutter-fill"
          aria-hidden="true"
          position="absolute"
          left={`${SHUTTER_INSET}px`}
          top={`${SHUTTER_INSET}px`}
          boxSize={`${SHUTTER}px`}
          borderRadius="full"
          bg="brand.accentText"
          transform="scale(0)"
          transition="transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)"
          zIndex={-1}
        />
        <Box
          className="shutter-ring"
          aria-hidden="true"
          flex="none"
          boxSize={`${SHUTTER}px`}
          display="grid"
          placeItems="center"
          border="2px solid"
          borderColor="brand.accentText"
          borderRadius="full"
          transition="border-color 0.35s ease"
        >
          <Box
            className="shutter-disc"
            boxSize="36px"
            borderRadius="full"
            bg="brand.accentText"
            transition="transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease"
          />
        </Box>
        <Text as="span" fontFamily="heading" fontWeight="500" fontSize={{ base: '1.5625rem', md: '1.75rem' }} lineHeight="1" letterSpacing="0.015em" whiteSpace="nowrap">
          Book a Session
        </Text>
      </Box>
    </VStack>
  );

  return (
    <>
    {/* Heights use `lvh` (large viewport height) rather than `vh`/`dvh`.
        - `dvh` changes with chrome retract/extend → layout shifts on
          every scroll → the glitchy redraw issue.
        - `vh` on iOS Safari already maps to `lvh` (max viewport, chrome
          hidden) but isn't guaranteed on every browser.
        - `lvh` is explicitly the largest-possible viewport and is
          stable across chrome state changes everywhere, supported in
          Chrome 108+, Safari 15.4+, Firefox 101+ (all 2022, universal
          today). This locks the hero's CSS dimensions for the entire
          session unless the device orientation actually flips. */}
    <Box
      ref={sectionRef}
      position="relative"
      width="100%"
      height={`${SECTION_HEIGHT_VH}lvh`}
      bg="white"
    >
      {/* The stretch where the hero is settled and still: see useHoldAt. */}
      <Box
        ref={stopRef}
        data-hero-stop
        aria-hidden="true"
        position="absolute"
        top={`${ANIMATIONS_END_VH}lvh`}
        left={0}
        w="1px"
        h={`${STABLE_SCROLL_VH}lvh`}
        pointerEvents="none"
      />
      <Box
        position="sticky"
        top={0}
        width="100%"
        height="100lvh"
        overflow="hidden"
        bg="white"
      >
        {/* HEADER, anchored CAMERA_GAP px above the camera's top edge. Symmetric
            with the footer below, and now genuinely so: both stretch with
            left:0/right:0 and centre their own content. Whitespace between header and camera no longer
            balloons on tall viewports because the position tracks the camera's
            final size, not the viewport top. */}
        {/* Anchored to the middle of the lvh sticky, symmetric with the
            footer below. */}
        <Box
          position="absolute"
          /* The svh value is guarded, and the guard is not ceremony. An
             unparseable declaration is DROPPED, and a dropped `bottom` on an
             absolutely positioned box is not "slightly wrong", it is `auto`:
             the header collapses to the top of the sticky and stacks under the
             navbar. The plain calc below is exactly what shipped before, so
             anything that cannot read svh gets the old composition rather than
             a broken one. Safari before 15.4, Chrome before 108, Firefox
             before 101 and old WebViews. */
          /* `100%` IS `100lvh`, the sticky's own height, so this is the same
             edge measured from the bottom. Guarded because a dropped `bottom`
             is `auto`, which would stack the header under the navbar. */
          sx={{
            bottom: `calc(50% + ${headerBottomOffset}px)`,
            '@supports (height: 100svh)': {
              bottom: `calc(100% - 50svh + ${headerBottomOffset}px)`,
            },
          }}
          // Full-bleed, and centred by PageHeader itself rather than by
          // `left: 50%` + a translate. That combination looks equivalent but
          // is not: with `width: auto` the shrink-to-fit AVAILABLE width of an
          // absolutely positioned box starts at its `left` edge, so `left: 50%`
          // capped this header's layout width at vw/2 while translateX only
          // moved the result back to centre. The h1 was being wrapped inside
          // half the screen it appeared to span, which forced a THIRD title
          // line at 992-1054px and 768-806px. Because the header is anchored
          // by its BOTTOM, that extra line grew upward and pushed the eyebrow
          // and rule behind the fixed navbar. HEADER_CONTENT_* budgets for two
          // lines; giving the title its real measure is what makes that true.
          left="0"
          right="0"
          px={{ base: 4, md: 8 }}
          zIndex={3}
        >
          <MotionBox style={{ opacity: headerOpacity, y: headerY, pointerEvents: headerTaps }}>
            {/* The homepage h1. Was a hand-rolled 18/24/30px italic block with
                its own eyebrow tracking and its own rule; it is now the shared
                PageHeader so it matches every other page's header exactly.
                The vertical budget constants above were re-derived for the
                larger pageTitle, see HEADER_CONTENT_*. */}
            <PageHeader eyebrow="Veronika Polbina" largeEyebrow title="Wedding & Portrait Photographer" />
          </MotionBox>
        </Box>

        {/* CAMERA, absolutely positioned, centered. Natural CSS size is
            viewport-fill (huge); CSS transform scale shrinks it DOWN during
            scroll. Wrapped in a centering Box so motion's x/y can be relative
            to own size on top of the -50% centering transform. */}
        <Box
          position="absolute"
          top="50%"
          left="50%"
          transform="translate(-50%, -50%)"
          zIndex={2}
        >
          {/* transform-origin stays at element center (default). Shrinking
              toward LCD center would anchor the small camera at the LCD
              position within the huge natural box, i.e. bottom-left of the
              viewport. Scaling around the body center keeps the body centered
              at viewport center at scroll end. The motion x/y still puts the
              LCD at viewport center at scroll start. */}
          <MotionBox
            style={{
              scale: cameraScale,
              x: cameraOffsetX,
              y: cameraOffsetY,
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transformStyle: 'preserve-3d',
              willChange: 'transform',
            }}
          >
            <CameraBody isPortrait={size.isPortrait} width={size.natural}>
              {/* hideDevIndicator intentionally omitted, ImageCarousel gates its
                  controls on isDevelopment internally, so they only appear in
                  `npm run dev` (Prev/Next/Pause for testing hero candidates) and
                  stay completely off in production. */}
              {/* cameraScale is handed down so the rail can fade out as the
                  LCD shrinks. It lives inside CameraBody, so it is already
                  inside the transform and travels with the photo; what it
                  cannot do by itself is know when it has become too small to
                  read or to hit. */}
              <ImageCarousel images={images} height="100%" showIndex indexScale={cameraScale} />
              {fired && (
                <Box
                  position="absolute"
                  inset={0}
                  bg="white"
                  zIndex={7}
                  pointerEvents="none"
                  sx={{
                    '@keyframes lcdFlash': { '0%': { opacity: 0 }, '18%': { opacity: 0.9 }, '100%': { opacity: 0 } },
                    animation: 'lcdFlash 0.65s ease-out both',
                  }}
                />
              )}
            </CameraBody>
          </MotionBox>
        </Box>

        {/* FOOTER, when the camera + footer can fit inside the sticky
            viewport, anchor it just below the camera's bottom edge and let it
            fade in with the cinematic. When they can't (extracted mode, eg.
            landscape phone), the footer is rendered as a sibling AFTER the
            sticky section instead, see below. */}
        {!size.extractFooter && (
          <Box
            position="absolute"
            // Same svh frame as the header above, same reasoning, same
            // guard. On a desktop this is `calc(50% + offset)` exactly.
            sx={{
              top: `calc(50% + ${footerTopOffset}px)`,
              '@supports (height: 100svh)': {
                top: `calc(50svh + ${footerTopOffset}px)`,
              },
            }}
            // Same fix as the header above, and it was NOT merely latent here.
            // `left: 50%` + `width: auto` capped this box's layout width at
            // vw/2; shrink-to-fit floors at min-content so it did not collapse
            // as far as the header did, but it still landed BELOW the row's
            // 543px max-content everywhere from 768px to 1055px. The row was
            // squeezed by 15-17px, which is enough to wrap "Scranton, PA" onto
            // a second line while "12+ Years" and "Worldwide" stayed on one
            // knocking the three stat blocks out of vertical alignment, the
            // exact misalignment the gap comment below describes fixing on
            // mobile. It also took the footer to 167px against FOOTER_RESERVED
            // of 166. Stretching the box gives the row its real measure.
            left="0"
            right="0"
            px={{ base: 4, md: 8 }}
            zIndex={3}
            /**
             * A positioning wrapper, not a surface. It is stretched edge to
             * edge at zIndex 3 and was capturing every tap across the full
             * width of the hero: elementFromPoint over the carousel's number
             * rail returned THIS div rather than the button underneath, so
             * the numbers looked live and did nothing when pressed.
             *
             * Raising the rail's own z-index cannot fix it. The rail lives
             * inside the camera, which is a transformed element and therefore
             * its own stacking context at zIndex 2, so everything inside it
             * loses to this box whatever value it uses.
             *
             * The child re-enables taps for itself, and only while it is
             * actually visible. See footerTaps.
             */
            pointerEvents="none"
          >
            <MotionBox style={{ opacity: footerOpacity, y: footerY, pointerEvents: footerTaps }}>
              {footerContent}
            </MotionBox>
          </Box>
        )}

        {/* Viewfinder corners */}
        <ViewfinderCorner corner="tl" opacity={cornerOpacity} />
        <ViewfinderCorner corner="tr" opacity={cornerOpacity} />
        <ViewfinderCorner corner="bl" opacity={cornerOpacity} />
        <ViewfinderCorner corner="br" opacity={cornerOpacity} />

        {/* Scroll progress indicator, vertical rail on the right edge of
            the viewport with a gold fill + travelling thumb dot, plus a
            small SCROLL label so it reads as a real UI element rather
            than a stray line. Fades in once scrolling starts and out as
            the cinematic settles. */}
        <MotionBox
          position="absolute"
          right={{ base: '18px', md: '32px' }}
          // The rail moves into the svh frame with the rest of the
          // composition. It is visible from progress 0.04 to 0.94, so it is
          // on screen at the same time as the settled camera, and leaving it
          // centred on the lvh sticky would have put it up to half a toolbar
          // below the middle of the strip the phone can see: measured 107px on
          // a 17 Pro Max in Safari, which is level with Book a Session rather
          // than with the camera. Identical on a desktop.
          marginTop="-86px"
          sx={{ top: '50%', '@supports (height: 100svh)': { top: '50svh' } }}
          zIndex={5}
          pointerEvents="none"
          display="flex"
          flexDirection="column"
          alignItems="center"
          style={{ opacity: progressOpacity }}
        >
          {/* Track */}
          <Box
            position="relative"
            width="2px"
            height="140px"
            bg="rgba(0, 0, 0, 0.14)"
            borderRadius="full"
          >
            {/* Gold fill, anchored to top of track, scaleY follows scroll */}
            <MotionBox
              position="absolute"
              top={0}
              left={0}
              width="100%"
              height="100%"
              bg="brand.accent"
              borderRadius="full"
              style={{
                scaleY: progressFill,
                transformOrigin: '50% 0%',
                boxShadow: '0 0 8px rgba(201, 169, 110, 0.55)',
              }}
            />
            {/* Travelling thumb dot at the leading edge of the fill */}
            <MotionBox
              position="absolute"
              left="50%"
              width="9px"
              height="9px"
              marginLeft="-4.5px"
              marginTop="-4.5px"
              borderRadius="full"
              bg="brand.accent"
              boxShadow="0 0 10px rgba(201, 169, 110, 0.85), 0 1px 3px rgba(0, 0, 0, 0.2)"
              style={{ top: progressThumbTop }}
            />
          </Box>
          {/* Small label. The token's negative marginRight cancels the
              trailing letter-space, which is what the old pl="0.3em" was
              faking by hand. */}
          {/* eyebrow, not eyebrowOnDark: the rail sits on the WHITE sticky
              container, not the photograph. eyebrowOnDark here was 2.24:1. */}
          <Text textStyle="eyebrow" mt={3}>
            Scroll
          </Text>
        </MotionBox>

        {/* "There is more below", the mark Alex picked (B7). A hairline ring
            around a down arrow, bobbing, which is the one option in that set
            that also reads as tappable. That matters: it appears after the
            cinematic, on a completely still screen, and on a phone there is no
            hover to suggest it does anything. So it IS a button.

            Bottom offset matches the viewfinder corners for the same reason
            they use it, the sticky is 100lvh, so anything nearer the bottom
            edge than ~100px sits behind iOS Safari's toolbar. Only rendered in
            the full layout: in extracted-footer mode the footer is already
            visible below the sticky, which makes the point by itself. */}
        {!size.extractFooter && (
          <MotionBox
            as="button"
            type="button"
            onClick={scrollPastHero}
            aria-label="Scroll to the rest of the page"
            position="absolute"
            /**
             * The same expression the scroll hint already uses, for the same
             * reason and now for the same frame.
             *
             * This used to be a flat 84px off the bottom of a 100lvh sticky,
             * which is a guess at how tall a toolbar is. Measured, it is not
             * enough: with 140px of chrome the ring sits 56px BEHIND Safari's
             * toolbar, so on the state Alex photographed the arrow he is being
             * asked to tap is not on the screen at all. `100lvh - 100svh` IS
             * the chrome by definition, so adding it back puts the ring a
             * fixed 28px above the part of the screen that is always visible,
             * on every device, with no measurement and no JavaScript.
             *
             * On a desktop the term is zero and this is the md value anyway.
             */
            bottom={{ base: '84px', md: '28px' }}
            left="50%"
            zIndex={5}
            display="flex"
            alignItems="center"
            justifyContent="center"
            width="40px"
            height="40px"
            borderRadius="full"
            border="1px solid"
            borderColor="brand.accentBorder"
            bg="transparent"
            cursor="pointer"
            transition="border-color 0.3s ease, background 0.3s ease"
            _hover={{ borderColor: 'brand.accent', bg: 'rgba(201, 169, 110, 0.08)' }}
            sx={{
              WebkitTapHighlightColor: 'transparent',
              /* `100lvh - 100svh` IS the chrome, so the ring sits a fixed 28px
                 above the part of the screen that is always visible. The flat
                 84px above was a guess at a toolbar's height: measured, the
                 chrome on a 17 Pro Max in Safari is 214px, so the ring sat
                 130px below the visible bottom and the arrow the visitor is
                 asked to tap was not on the screen at all. Falls back to the
                 84/28 above wherever svh cannot be parsed. */
              '@supports (height: 100svh)': {
                bottom: 'calc(100lvh - 100svh + env(safe-area-inset-bottom, 0px) + 28px)',
              },
            }}
            // Same rule as the header and footer above: it is a real button,
            // so it must not be tappable during the stretch of the cinematic
            // where it is not on screen yet.
            style={{ opacity: nextCueOpacity, x: '-50%', pointerEvents: nextCueTaps }}
          >
            <m.svg
              width="12"
              height="14"
              viewBox="0 0 12 14"
              fill="none"
              stroke={brand.accent}
              strokeWidth="1"
              aria-hidden="true"
              animate={{ y: [0, 3.5, 0] }}
              transition={{ duration: 2.2, ease: 'easeInOut', repeat: Infinity }}
            >
              <path d="M6 1 L6 12" />
              <path d="M1.6 7.8 L6 12.4 L10.4 7.8" />
            </m.svg>
          </MotionBox>
        )}

        {/* Scroll hint, pinned higher on mobile (110px) so it clears the
            iOS Safari / Chrome bottom toolbar; tighter on desktop where
            there's no chrome to worry about. Both the SCROLL text and the
            mouse outline were bumped to higher opacity + stronger shadows
            so the whole thing stays readable over any LCD photo. */}
        <MotionBox
          position="absolute"
          /**
           * ANCHORED TO THE VISIBLE BOTTOM, not to the sticky box's bottom.
           *
           * The sticky is height 100lvh, the LARGE viewport, the one measured
           * with the browser chrome HIDDEN. A phone almost always has its
           * toolbar showing, so the bottom of that box is behind it, and a
           * fixed 110px offset was landing inside that strip. On an iPhone 15
           * Pro Max in Safari, whose bar is the tallest of the lot, the cue and
           * the numbers under it were not on screen at all.
           *
           * 100lvh minus 100svh IS the toolbar's height, by definition: svh is
           * the viewport with chrome shown, lvh with it hidden. Adding it back
           * puts this a fixed distance above the part of the screen that is
           * always visible, on every device, with no measurement and no
           * JavaScript. Both units are constants, so the cue never moves when
           * the bar slides away, which is what kept the number rail drifting.
           *
           * On a desktop lvh and svh are equal, so the term is zero and the
           * md value governs anyway.
           */
          bottom={{
            base: 'calc(100lvh - 100svh + env(safe-area-inset-bottom, 0px) + 28px)',
            md: '40px',
          }}
          left="50%"
          transform="translateX(-50%)"
          zIndex={5}
          pointerEvents="none"
          style={{ opacity: scrollHintOpacity }}
        >
          {/* The number rail measures THIS block, label plus mouse, and centres
              itself on it. Measuring the label alone put the numbers 24px high,
              level with the word rather than with the cue as an object. The
              label keeps its own marker so the rail knows how wide a gap to
              leave in the middle of the row. */}
          <VStack data-hero-scroll-block spacing={3} align="center">
            {/* Same label, same token, only the colour differs because this
                one sits over the LCD photo. textShadow stays: it is a
                legibility affordance, not a type treatment. */}
            <Text
              data-hero-scroll-cue
              textStyle="eyebrowOnDark"
              color="white"
              textShadow="0 1px 2px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.6)"
            >
              Scroll
            </Text>
            <Box
              position="relative"
              width="22px"
              height="36px"
              border="1.5px solid"
              borderColor="brand.accent"
              borderRadius="14px"
              boxShadow="0 1px 8px rgba(0,0,0,0.5), 0 0 0 1px rgba(0,0,0,0.15)"
            >
              <m.div
                style={{
                  position: 'absolute',
                  top: 6,
                  left: '50%',
                  marginLeft: -1.5,
                  width: 3,
                  height: 7,
                  background: brand.accent,
                  borderRadius: 2,
                  boxShadow: '0 0 8px rgba(201,169,110,1)',
                }}
                animate={{
                  y: [0, 12, 12],
                  opacity: [1, 0, 0],
                }}
                transition={{
                  duration: 1.6,
                  ease: 'easeInOut',
                  repeat: Infinity,
                  repeatDelay: 0.1,
                }}
              />
            </Box>
          </VStack>
        </MotionBox>
      </Box>
    </Box>
    {/* Extracted footer: sibling of the sticky section, not inside it. Once
        the sticky scrolls past the viewport, this block appears underneath as
        a regular flow element, guaranteed to never overlap the next section
        (Instagram) because it's part of the normal document flow, not pinned
        or offset. */}
    {size.extractFooter && (
      <Box
        width="100%"
        bg="white"
        py={6}
        px={4}
        display="flex"
        justifyContent="center"
      >
        {footerContent}
      </Box>
    )}
    </>
  );
};

export default HeroSection;
