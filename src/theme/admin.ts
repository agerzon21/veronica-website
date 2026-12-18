import { extendTheme } from '@chakra-ui/react';
import base from './index';

/**
 * The signed-in admin's own look (Alex, 2026-12-17: the old one felt outdated
 * and hard to use). Same gold, same two typefaces, but a tool rather than a
 * magazine page: sentence case instead of tiny tracked capitals, type a size
 * up, warm ink instead of blue-grey, round white cards on a tinted ground.
 *
 * Done by re-setting the named styles and scales the admin already uses, so
 * every page follows without being told. The public site and the client portal
 * never load this file: it is mounted in Admin.tsx, after sign-in.
 */
const label = { fontFamily: 'body', textTransform: 'none', letterSpacing: '0', marginRight: 0 } as const;

const adminTheme = extendTheme(base, {
  /** Read by CTAButton: rounded, sentence case, a weight up. */
  buttonLook: 'soft',

  colors: {
    gray: {
      50: '#f7f4ee',
      100: '#f0ece4',
      200: '#e7e1d7',
      300: '#d2cabd',
      400: '#9d9588',
      500: '#716a5f',
      600: '#57514a',
      700: '#3d3833',
      800: '#25211d',
    },
    // The menu is the darkroom (2026-12-17, "make it look cooler"): espresso
    // with cream words and gold for where you are, the same dark as the lens
    // dial on the public gallery. Pages stay light, so reading is unchanged.
    admin: {
      ground: '#f3f0ea',
      rail: '#1d1a17',
      tint: '#f3ead6',
      ink: '#1d1a17',
      inkRaised: '#2a2621',
      cream: '#f4ede1',
      creamSoft: 'rgba(244, 237, 225, 0.66)',
      creamFaint: 'rgba(244, 237, 225, 0.42)',
      gold: '#e6cf9f',
    },
  },

  fontSizes: {
    '2xs': '0.75rem',
    xs: '0.8125rem',
    sm: '0.9375rem',
    note: '0.8125rem',
    micro: '0.6875rem',
    detail: '1rem',
  },

  radii: { sm: '14px', md: '14px', lg: '18px', xl: '22px' },

  sizes: { admin: '80rem' },

  components: {
    Badge: {
      baseStyle: { ...label, fontSize: '0.75rem', fontWeight: '500', borderRadius: 'full', px: '9px', py: '4px', lineHeight: 1.15 },
    },
    Input: { variants: { outline: { field: { borderColor: 'gray.300', borderRadius: '12px', bg: 'white' } } } },
    Textarea: { variants: { outline: { borderColor: 'gray.300', borderRadius: '12px', bg: 'white' } } },
    Select: { variants: { outline: { field: { borderColor: 'gray.300', borderRadius: '12px', bg: 'white' } } } },
    Button: { baseStyle: { borderRadius: 'full', fontWeight: '500' } },
    Modal: { baseStyle: { dialog: { bg: 'white' }, overlay: { bg: 'rgba(37, 33, 29, 0.45)' } } },
    Drawer: { baseStyle: { overlay: { bg: 'rgba(37, 33, 29, 0.45)' } } },
  },

  textStyles: {
    adminTitle: {
      fontFamily: 'heading',
      fontSize: { base: '2.125rem', md: '2.875rem' },
      fontWeight: '400',
      lineHeight: 1.1,
      color: 'gray.800',
      // The serif's everyday figures hang below the line and read as a mistake in a title.
      fontVariantNumeric: 'lining-nums',
    },
    adminSection: { ...label, fontSize: '1.125rem', fontWeight: '500', lineHeight: 1.35, color: 'gray.800' },
    fieldLabel: { ...label, fontSize: '0.875rem', fontWeight: '500', lineHeight: 1.4, color: 'gray.600' },
    formLabel: { ...label, fontSize: '0.875rem', fontWeight: '500', lineHeight: 1.4, color: 'gray.600' },
    metaCaption: { ...label, fontSize: '0.8125rem', fontWeight: '400', lineHeight: 1.45, color: 'gray.500' },
    eyebrow: { ...label, fontSize: '0.875rem', fontWeight: '500', lineHeight: 1.4, color: 'brand.accentText' },
    tabLabel: { ...label, fontSize: { base: '0.9375rem', md: '0.875rem' }, fontWeight: '500', lineHeight: 1.2 },
  },
});

export default adminTheme;
