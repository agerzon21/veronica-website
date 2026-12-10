import {
  Box,
  VStack,
  HStack,
  Text,
  Input,
  Select,
  Checkbox,
  Flex,
  Icon,
  Badge,
  Textarea,
  SimpleGrid,
  Stack,
  IconButton,
  Spinner,
  Grid,
} from '@chakra-ui/react';
import { CARD_FEE_DISCOUNT_METHOD, cardAmountFor, cardPricingOf, isNotMoneyReceived, type CardPricing } from '../data/payment-handles';
import {
  SALES_TAX_CONTRACT_KEYS,
  CARD_PRICE_CONTRACT_KEYS,
  SALES_TAX_MODES,
  bookingOwedTotal,
  isSalesTaxMode,
  salesTaxModeOf,
  type SalesTaxMode,
} from '../data/sales-tax';
import { fmtAdminDate, fmtAdminDateTime } from '../utils/adminDate';
import FaPlus from '../icons/fa/FaPlus';
import FaHome from '../icons/fa/FaHome';
import type { SameClientSeed } from './AdminNewClient';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import FaCheck from '../icons/fa/FaCheck';
import FaUndo from '../icons/fa/FaUndo';
import FaExternalLinkAlt from '../icons/fa/FaExternalLinkAlt';
import FaTrash from '../icons/fa/FaTrash';
import FaMapMarkerAlt from '../icons/fa/FaMapMarkerAlt';
import FaMobileAlt from '../icons/fa/FaMobileAlt';
import FaEnvelope from '../icons/fa/FaEnvelope';
import FaImages from '../icons/fa/FaImages';
import FaClock from '../icons/fa/FaClock';
import FaKey from '../icons/fa/FaKey';
import FaFileSignature from '../icons/fa/FaFileSignature';
import FaClipboardList from '../icons/fa/FaClipboardList';
import FaUser from '../icons/fa/FaUser';
import FaCog from '../icons/fa/FaCog';
import FaCopy from '../icons/fa/FaCopy';
import FaPaperPlane from '../icons/fa/FaPaperPlane';
import DeliveryBadge, { DELIVERY_TERMINAL, deliveryStateOf } from './DeliveryBadge';
import { deliveryMessageText } from '../data/delivery-message';
import { galleryHeading, greetingName, welcomeNames } from '../data/client-greeting';
import { DEFAULT_DISCOUNT_LABEL } from '../data/discount';
import { followUpPrompt, followUpState, type FollowUpReason } from '../data/follow-up';
import { longEventDate, standingInWords, type AdminPortalSummary } from './adminClients';
import { retainerProblem, suggestedRetainer } from '../data/retainer';
import { ExpiryRibbon, GalleryTitle } from './GalleryHeading';
import FaChevronLeft from '../icons/fa/FaChevronLeft';
import FaChevronRight from '../icons/fa/FaChevronRight';
import {
  type SessionLocation,
  EMPTY_LOCATION,
  MAX_LOCATIONS,
  parseLocations,
  primaryAddress,
  directionsUrl,
} from '../data/sessionLocations';
import { parseCoverageWindow } from './clientPrefill';
import FaChevronUp from '../icons/fa/FaChevronUp';
import FaChevronDown from '../icons/fa/FaChevronDown';
import FaTimes from '../icons/fa/FaTimes';
import type { IconType } from 'react-icons';
import CTAButton from './ui/CTAButton';
import ConfirmDialog from './ui/ConfirmDialog';
import FaEyeSlash from '../icons/fa/FaEyeSlash';
import SubTabButton from './ui/SubTabButton';
import AdminClientInsurance, { type InsuranceState } from './AdminClientInsurance';
import AdminBackButton from './ui/AdminBackButton';
import {
  CONTRACT_TEMPLATES,
  CONTRACT_TYPE_ORDER,
  OPTIONAL_CLAUSES,
  extractVariableKeys,
  isContractTemplateKey,
  requiredVariablesFor,
  type ContractTemplateSpec,
} from '../data/contract-template';
import { useAdminLang, type AdminLang } from '../i18n/admin';
import { appleMapsLink, googleDirectionsLink, wazeLink } from '../data/travel-fee';
import { travelCopy } from './travelCopy';
import MobileSheetModal, { MobileSheetFooter } from './ui/MobileSheetModal';
import AdminPortalPreview from './AdminPortalPreview';
import { buildShareMessage, galleryDirectUrl } from './galleryShare';

interface Props {
  portalId: string;
  adminPassword: string;
  adminLevel: 'admin' | 'super';
  onBack: () => void;
  /**
   * Reports whether anything on this screen is half typed.
   *
   * The shell needs it because the nav now lives OUTSIDE this component: a tab
   * tap is an exit from this screen, and every exit has to meet the same guard
   * that Back does, or a half written contract variable goes in the bin with
   * no warning at all.
   */
  onDirtyChange?: (unsavedFieldNames: string[]) => void;
  /**
   * Move to the booking either side of this one, in the order the Clients
   * list shows them. Null at the ends. Reviewing five bookings before a
   * weekend was five full round trips through the list.
   */
  onPrev?: (() => void) | null;
  onNext?: (() => void) | null;
  /** Open another booking's record (this client's other sessions). */
  onOpenClient?: (id: string) => void;
  /** "Add a session for this client": the New Client form, seeded with them. */
  onAddSession?: (seed: SameClientSeed) => void;
  /** Open this client's email thread in Messages (found or started by messages-open-client). */
  onEmailClient?: (conversationId: string) => void;
  /** Send follow-up: open the client's thread with the Assistant asked for a draft (Admin.tsx startFollowUp). */
  onFollowUp?: (portalId: string, prompt: string) => Promise<void> | void;
}

interface PortalDetail {
  id: string;
  mode: 'simple' | 'full';
  session_type: string | null;
  partner_1_full_name: string | null;
  partner_2_full_name: string | null;
  // Who the photos-are-ready message greets; the display name is a label.
  partner_1_first_name?: string | null;
  partner_2_first_name?: string | null;
  // The gallery page's own heading (migration 055), instead of "Welcome, X".
  gallery_title?: string | null;
  // Booked together as a package (migration 057), and the price on its own.
  package_id?: string | null;
  regular_amount?: number | null;
  // Its own discount (migration 058), before any package share.
  discount_amount?: number | null;
  /** When a message last actually went out to this client (portal-detail). */
  last_contact_at?: string | null;
  discount_label?: string | null;
  client_display_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  session_location: string | null;
  session_locations?: unknown;
  same_date_bookings?: Array<{ id: string; client_display_name: string | null; session_type: string | null }>;
  // The same client's other sessions (same email, one login: portal/_account.ts).
  same_client_bookings?: Array<{
    id: string;
    client_display_name: string | null;
    session_type: string | null;
    contract_template_key?: string | null;
    event_date: string | null;
    contract_status?: string | null;
    contract_total_amount?: number | null;
    regular_amount?: number | null;
    package_id?: string | null;
    // Where it stands, for the preview and for a follow-up about another booking.
    contract_retainer_amount?: number | string | null;
    paid_to_date?: number | string | null;
    charges_total?: number;
    complimentary?: boolean | null;
    sales_tax?: string | null;
    gallery_delivered_at?: string | null;
  }>;
  event_date: string | null;
  gallery_password: string;
  /**
   * Short-lived HMAC from the admin endpoint, appended to the preview link so
   * Vero can see an undelivered gallery. Null when the signing secret is not
   * configured, in which case the preview simply behaves like a client's.
   */
  gallery_preview_token?: string | null;
  gallery_enabled: boolean;
  /** Shot for free, for family or friends (migration 048). Owes nothing, whatever the total. */
  complimentary?: boolean;
  /** Set aside from the Clients list (migration 059). Hidden, never deleted. */
  archived_at?: string | null;
  /** Pennsylvania sales tax for this booking (migration 049, src/data/sales-tax.ts). */
  sales_tax?: SalesTaxMode;
  /** Who pays the card fee (migration 054, src/data/payment-handles.ts). Absent reads as 'single'. */
  card_pricing?: CardPricing;
  drive_url: string | null;
  gallery_delivered_at: string | null;
  gallery_expires_at: string | null;
  contract_status: 'none' | 'pending' | 'signed' | 'void';
  contract_template_key: string;
  contract_variables: Record<string, string> | null;
  contract_signed_at: string | null;
  contract_signed_pdf_available: boolean;
  contract_total_amount: number | null;
  contract_retainer_amount: number | null;
  paid_to_date: number;
  /**
   * Sum of the charges added after the booking (extra time, costs paid on the
   * day). Owed on top of contract_total_amount, so every balance on this
   * screen is total + charges_total - paid_to_date, never total - paid.
   */
  charges_total: number;
  setup_token: string | null;
  invite_email_id: string | null;
  delivery_email_id: string | null;
  delivery_email_sent_at: string | null;
  invite_sent_at: string | null;
  client_has_password: boolean;
  // Per-event insurance. There is no annual policy, so what was bought for
  // THIS booking lives on the booking. See AdminClientInsurance.
  insurance_status?: string;
  insurance_trigger?: string | null;
  insurance_note?: string | null;
  insurance_billable?: boolean;
  insurance_estimate?: string | number | null;
  insurance_actual?: string | number | null;
  insurance_provider?: string | null;
  insurance_policy_ref?: string | null;
  insurance_document_url?: string | null;
  insurance_additional_insured?: string | null;
  insurance_purchased_at?: string | null;
  insurance_charge_id?: string | null;
}

interface PaymentEntry {
  id: string;
  amount: number;
  method: string | null;
  note: string | null;
  paid_at: string;
  /**
   * A tip settles nothing. It is in this list but not in paid_to_date, so
   * summing this array to reach a balance would overstate what has been paid.
   * Migration 043.
   */
  kind: 'payment' | 'tip';
  /** 'manual' is money Vero logged (Zelle, cash); 'stripe' came by card. */
  source?: 'manual' | 'stripe';
  status?: string;
  /**
   * What the row settled, when not all of it: a card payment on a dual-priced
   * booking, where $103.30 by card settles $100.00 (migration 054).
   */
  credited_amount?: number | null;
}

/** A charge reason, as stored. The table CHECKs these same three values. */
type ChargeReason = 'overtime' | 'expense' | 'other';

interface ChargeEntry {
  id: string;
  amount: number;
  // Widened to string because it arrives from the database, and a value this
  // bundle predates should still render rather than crash the screen.
  reason: string;
  note: string | null;
  charged_at: string;
}

/**
 * The date string a CONTRACT carries, byte for byte.
 *
 * Deliberately not formatDate: that one uses a short month for the screen
 * ("Oct 11, 2026"), while the create form writes a long one into
 * {{event_date}} ("October 11, 2026"). Comparing the two formats would report
 * every booking as out of step with its own contract.
 */
const contractDateString = (iso: string | null): string => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

// "15:00" to "3:00 PM", the way the New Client form writes a time
// (fmtTime12h there), so a seeded Starts box reads like one typed by hand.
const to12h = (hhmm: string): string => {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

const formatDate = (iso: string | null): string => {
  // No long dashes, anywhere. An empty cell reads as empty on its own.
  if (!iso) return '';
  // Treat the date part as UTC so a 'YYYY-MM-DD' (or midnight-UTC ISO)
  // doesn't slide back a day in the viewer's local timezone.
  const datePart = iso.split('T')[0];
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

/**
 * The address she should actually drive to.
 *
 * The COLUMN first, the contract second. session_location is operational and
 * she can correct it the morning of a shoot; contract_variables.event_location
 * is what the client agreed to and is frozen once signed. On a signed booking
 * those legitimately differ. Gallery-only bookings have no contract at all, so
 * without the column they had no address.
 *
 * Trim then ||, never ??. A cleared field used to reach here as an empty
 * string, which is not nullish, so the fallback did not fire and the top of
 * the screen said there was no address while the contract section below still
 * showed one. The server now stores null for a cleared field, and this side no
 * longer depends on it doing so.
 */
function effectiveAddress(p: {
  session_location?: string | null;
  contract_variables?: Record<string, string> | null;
}): string {
  // The LIST first, because it is what she edits now and session_location is
  // its mirror. The mirror is still consulted for rows written before the
  // list existed, and the contract variable last, for gallery-only bookings
  // that never had either.
  const fromList = primaryAddress(parseLocations((p as { session_locations?: unknown }).session_locations));
  return fromList || (p.session_location ?? '').trim() || (p.contract_variables?.event_location ?? '').trim();
}

/**
 * Contract variables the server derives from the amount columns and the
 * booking's sales tax setting. Never typed.
 */
const DERIVED_MONEY_KEYS = new Set<string>([
  'total_amount',
  'retainer_amount',
  'remaining_balance',
  ...SALES_TAX_CONTRACT_KEYS,
  ...CARD_PRICE_CONTRACT_KEYS,
]);

const formatMoney = (amount: number | null): string => {
  // Matches formatDate above: nothing, not a dash. Every call site here is
  // guarded today, but the same helper on the Clients list was not.
  if (amount === null || amount === undefined) return '';
  /*
   * To the cent whenever there are cents. This rounded to whole dollars, and
   * once direct payments arrived at the card-free price that stopped being
   * cosmetic: a $485.20 Zelle retainer read "$485", the waiver button offered
   * "$15" and waived $14.80, and a booking owing 40 cents read "Owes $0".
   * The client's own portal always showed cents, so the two screens disagreed
   * about the same payment.
   */
  const cents = Math.round(amount * 100);
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
};

/**
 * CONTRACT_TEMPLATES lookup that cannot fall through to Object.prototype.
 *
 * The registry is a plain object and these keys come out of the database, so a
 * bare CONTRACT_TEMPLATES[key] answers 'constructor' and 'toString' with
 * something truthy: a row filed as 'constructor' rendered its type as "Object",
 * and the variable editor below would have handed extractVariableKeys an
 * undefined template and thrown the whole screen away. _portal-update.ts guards
 * the identical trap on the way in (see the hasOwnProperty note at its template
 * check), so guard it the same way on the way out.
 */
const templateSpecFor = (key: string | null | undefined): ContractTemplateSpec | undefined =>
  key && isContractTemplateKey(key) ? CONTRACT_TEMPLATES[key] : undefined;

// Contract/session type keys ('wedding', 'other') are storage values, not
// labels, and 'other' in particular reads like a bug on screen. Unknown keys fall
// through unchanged rather than rendering blank: a row pointing at a type we
// no longer recognise should still say what it points at.
const typeLabel = (key: string | null): string => {
  if (!key) return '';
  return templateSpecFor(key)?.name ?? key;
};

/**
 * The shape a session label is stored in: lowercase, hyphenated.
 *
 * Every other place that writes this column already does this. The create
 * form runs it on each keystroke of Session Label, and SessionTypePicker's
 * Custom box runs the identical transform for gallery-only rows. This screen
 * was the one that did not, so the same shoot could be filed as
 * "Newborn Shoot" from here and "newborn-shoot" from there, and the Clients
 * list, the calendar and the heading above all print the column raw.
 *
 * Live on every keystroke, like the create form, which is why the edge hyphens
 * a half-typed word leaves behind ("newborn ") come off separately on save
 * rather than fighting the cursor while she types.
 */
const sessionLabelSlug = (raw: string): string => raw.toLowerCase().replace(/\s+/g, '-');
const cleanSessionLabel = (raw: string): string =>
  sessionLabelSlug(raw.trim()).replace(/^-+|-+$/g, '');

/**
 * Every variable any type treats as a clause switch.
 *
 * OPTIONAL_CLAUSES alone is not the answer: maternity_clauses_enabled is never
 * offered as a choice, so it lives only in the maternity spec's
 * defaultVariables. Anything in here is a 'yes' / '' flag and must never reach
 * a text input, because pruneEmptyOptionalSections reads any non-blank string
 * as "clause on".
 */
const ALL_CLAUSE_KEYS = new Set<string>([
  ...Object.keys(OPTIONAL_CLAUSES),
  ...CONTRACT_TYPE_ORDER.flatMap((key) =>
    Object.keys(CONTRACT_TEMPLATES[key].defaultVariables ?? {}),
  ),
]);

/**
 * Who on this screen is holding work that has not been written down yet.
 *
 * Every editable thing here keeps its own draft in its own component and only
 * posts on an explicit Save: the Drive URL, the gallery password, the session
 * type, the five Details boxes, the client password override, the payment
 * composer, the charge composer and the two dozen contract variables. Back was
 * a plain onBack(), so every one of those drafts went in the bin without a
 * word. On the contract editor that is twenty minutes of typing, and the only
 * signal anything had happened was that the boxes were empty again when she
 * came back.
 *
 * A context rather than props because the alternative is threading a callback
 * through ten call sites and two levels of nesting, which is the kind of change
 * a redesign of this screen would have to unpick. A sub-form calls
 * useDirtyFlag next to the state it is describing, and moving that sub-form
 * somewhere else on the page moves its dirty reporting with it.
 *
 * The flag is DIRTY, not FOCUSED: every caller passes its own existing
 * "differs from what is stored" test, the same one that already decides
 * whether the Save button is on screen. A warning that fired merely because a
 * box had been clicked into would be dismissed unread within a day, and then
 * the real one would be too.
 */
type DirtyMark = (key: string, label: string | null) => void;
const DirtyCtx = createContext<DirtyMark | null>(null);

/**
 * Report one sub-form's unsaved state, under a name Vero would recognise.
 *
 * The key is a useId, so an instance is identified by being itself rather than
 * by a label that is translated and, in the case of the gallery password and
 * the account password, very nearly duplicated. The cleanup clears the entry
 * on unmount, which is what keeps a field that stops rendering (the contract
 * editor disappearing the moment a contract is signed) from leaving a
 * permanent warning behind.
 */
function useDirtyFlag(dirty: boolean, label: string) {
  const mark = useContext(DirtyCtx);
  const key = useId();
  useEffect(() => {
    mark?.(key, dirty ? label : null);
    return () => mark?.(key, null);
  }, [mark, key, dirty, label]);
}

/**
 * Read a money amount the way a person types one.
 *
 * The bug this replaces: the save handler did `Number(v)`, and `Number('1,200')`
 * is NaN. `JSON.stringify` turns NaN into `null`, the server guards the write
 * on `typeof === 'number'`, so the update was skipped, `{ success: true }` came
 * back, and the reload showed the old number. A comma in a price is the
 * likeliest typo there is, and it silently did nothing while reporting that it
 * had worked. The balance, the Clients list, the client's own portal and the
 * delivery guard rail all kept the wrong figure.
 *
 * Accepts "1200", "1,200", "$1,200.00", " 1200 ". Rejects "1,20" and "12,34,56",
 * because a comma in the wrong place means she typed something she did not mean
 * and guessing which number she intended is worse than asking.
 *
 * Returns a number, null for a deliberately emptied field, or 'invalid'.
 */
const MONEY_SHAPE = /^\$?\s*(\d{1,3}(,\d{3})*|\d+)(\.\d{1,2})?$/;

const parseMoneyInput = (raw: string): number | null | 'invalid' => {
  const s = raw.trim();
  if (s === '') return null;
  if (!MONEY_SHAPE.test(s)) return 'invalid';
  const n = Number(s.replace(/[$,\s]/g, ''));
  // Belt and braces. The shape test already excludes these, but a money value
  // reaching the database as NaN or Infinity is the exact class of bug above.
  if (!Number.isFinite(n) || n < 0) return 'invalid';
  return n;
};

const daysUntil = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / (1000 * 60 * 60 * 24));
};

const AdminClientDetail = ({ portalId, adminPassword, adminLevel, onBack, onDirtyChange, onPrev, onNext, onOpenClient, onAddSession, onEmailClient, onFollowUp }: Props) => {
  const { t, lang } = useAdminLang();
  const [portal, setPortal] = useState<PortalDetail | null>(null);
  const [portalPreviewOpen, setPortalPreviewOpen] = useState(false);
  // Payments: which form is open (none until asked for), and whether the
  // rarely used money settings are showing.
  const [openMoneyForm, setOpenMoneyForm] = useState<'payment' | 'charge' | null>(null);
  // Which part of the record is open. A new client always opens on Overview.
  const [tab, setTab] = useState<ClientTab>('overview');
  useEffect(() => {
    setTab('overview');
    setOpenMoneyForm(null);
  }, [portalId]);
  const openTab = (next: ClientTab) => {
    setTab(next);
    document.getElementById('client-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const [moneyMoreOpen, setMoneyMoreOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [charges, setCharges] = useState<ChargeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingField, setSavingField] = useState<string | null>(null);
  // Two-step confirm for delivering with money outstanding. Same inline
  // pattern as the delete confirmations further down this file (there is no
  // modal component in here), so the warning stays on the page next to the
  // amounts it is talking about.
  const [unpaidConfirm, setUnpaidConfirm] = useState(false);

  // Names of the things currently holding unsaved work, keyed by the reporting
  // instance. Object.values comes back in insertion order, and effects run
  // child-first in tree order, so the list reads roughly top to bottom down the
  // page rather than in whatever order React felt like.
  const [dirtyLabels, setDirtyLabels] = useState<Record<string, string>>({});
  const markDirty = useCallback<DirtyMark>((key, label) => {
    setDirtyLabels((prev) => {
      if (label === null) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      // Bail on an unchanged label so a sub-form re-rendering on every
      // keystroke does not re-render the whole screen with it.
      if (prev[key] === label) return prev;
      return { ...prev, [key]: label };
    });
  }, []);
  const unsavedNames = Object.values(dirtyLabels);
  const hasUnsaved = unsavedNames.length > 0;
  // Two-step leave confirmation, same inline shape as the unpaid-delivery
  // panel above and the delete confirmations below.
  const [leaveConfirm, setLeaveConfirm] = useState(false);

  // Saving the last dirty field while the leave panel is open takes the panel
  // down with it. Without this the flag stayed true, and the NEXT character
  // typed anywhere on the screen would have popped the warning open again on
  // its own, with nobody having pressed Back. That is the false alarm this
  // whole guard is supposed to avoid.
  useEffect(() => {
    if (!hasUnsaved) setLeaveConfirm(false);
  }, [hasUnsaved]);

  // Tell the shell, so a nav tap from the bottom bar gets the same guard the
  // Back button has. Cleared on unmount, or leaving the screen would leave the
  // shell believing a screen that is gone still has unsaved work.
  // The NAMES, not just a flag, so the shell's dialog can say which fields
  // are at risk exactly as the inline panel does. Joined here rather than in
  // the shell so there is one list and one order.
  const unsavedKey = unsavedNames.join('\u0000');
  useEffect(() => {
    onDirtyChange?.(unsavedKey ? unsavedKey.split('\u0000') : []);
    // unsavedKey, not unsavedNames: a new array every render would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsavedKey, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.([]), [onDirtyChange]);

  /**
   * The same guard for the browser's own back gesture, a reload, and closing
   * the tab.
   *
   * The admin panel holds its current screen in React state (Admin.tsx's
   * `view`) and never touches history, so a swipe back or a Back press does
   * not return to the Clients list: it leaves /admin altogether and throws the
   * whole SPA away, drafts included. Nothing in the page can intercept that
   * after the fact, and the only in-app way to try would be to push a
   * synthetic history entry when this screen mounts, which changes how the
   * entire admin shell navigates and would not survive the redesign this
   * screen is queued for.
   *
   * beforeunload is the one mechanism that covers all three, it is the
   * browser's own dialog rather than a modal component this file does not
   * have, and it is registered ONLY while something is actually unsaved, so a
   * clean visit never sees it.
   *
   * Known gap, same one recorded in AdminAssistantChat: iOS Safari does not
   * reliably fire beforeunload on a pull to refresh. The answer there is a
   * per-keystroke draft store, which on this screen would mean persisting
   * every field on the page and is a redesign-sized change, so it is not
   * attempted here.
   */
  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Chrome ignores preventDefault alone on some versions and wants a
      // returnValue set; the string itself is never shown any more.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsaved]);

  /** The Email button: find or start this client's thread, then open it in Messages. */
  const emailClient = async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/messages-open-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, portal_id: portalId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.conversation_id) {
        onEmailClient?.(data.conversation_id);
      } else {
        setError(data.error || t.clientDetail.serverErrorStatus(res.status));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      setError(t.common.couldNotReach);
    }
  };

  const handleBack = () => {
    if (hasUnsaved) {
      setLeaveConfirm(true);
      return;
    }
    onBack();
  };

  const reload = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/portal-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPortal(data.portal);
        setPayments(data.payments);
        setCharges(data.charges ?? []);
      } else {
        setError(data.error || t.clientDetail.serverErrorStatus(res.status));
      }
    } catch {
      setError(t.common.couldNotReach);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalId]);

  const patch = async (patch: Record<string, unknown>, label: string): Promise<boolean> => {
    setSavingField(label);
    setError('');
    // Only gallery saves report under the gallery buttons; anything else
    // failing is said at the top, where it always was.
    if (!GALLERY_SAVE_LABELS.has(label)) setGalleryActive(false);
    try {
      const res = await fetch('/api/admin/portal-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId, patch }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await reload();
        return true;
      }
      setError(data.error || t.clientDetail.serverErrorStatus(res.status));
      return false;
    } catch {
      setError(t.common.couldNotReach);
      return false;
    } finally {
      setSavingField(null);
    }
  };

  const [resendingDelivery, setResendingDelivery] = useState(false);
  const [undeliverArmed, setUndeliverArmed] = useState(false);
  const [undelivering, setUndelivering] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  /**
   * A gallery button was the last thing pressed, so its failure is also said
   * under those buttons. The page-level error box sits at the top of a long
   * screen, out of sight of the button that caused it.
   */
  const [galleryActive, setGalleryActive] = useState(false);
  const GALLERY_SAVE_LABELS = new Set(['deliver', 'drive_url', 'gallery_email', 'gallery_expires_at', 'gallery_title']);

  /**
   * Take a delivery back.
   *
   * Exists because delivering to the wrong client was unrecoverable: the
   * release switch was in no patch list, so the only route back was the Danger
   * Zone delete, which cascades to payments and charges. Recovering from a
   * mis-click meant destroying the booking's financial history.
   */
  const undeliverGallery = async () => {
    setUndelivering(true);
    setError('');
    try {
      const res = await fetch('/api/admin/portal-deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId, undeliver: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUndeliverArmed(false);
        await reload();
      } else {
        setError(data.error || t.clientDetail.serverErrorStatus(res.status));
      }
    } catch {
      setError(t.common.couldNotReach);
    } finally {
      setUndelivering(false);
    }
  };

  /**
   * Send the photos-are-ready email again, without re-delivering.
   *
   * Deliberately NOT markDelivered(): that endpoint has no already-delivered
   * guard, so calling it twice re-stamps gallery_delivered_at and recomputes
   * the expiry, silently giving the client a different retention window than
   * the one they were told. resend_email touches only the email.
   */
  const resendDeliveryEmail = async () => {
    setResendingDelivery(true);
    setError('');
    try {
      const res = await fetch('/api/admin/portal-deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId, resend_email: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await reload();
      } else {
        // Named, not swallowed. This whole change exists because a failed send
        // used to be a console.error and a success response.
        setError(data.error || data.email?.error || t.clientDetail.serverErrorStatus(res.status));
      }
    } catch {
      setError(t.common.couldNotReach);
    } finally {
      setResendingDelivery(false);
    }
  };

  /**
   * The one-step send: an address if she typed one, the Drive link if it
   * changed, then delivery, which releases the photos and sends the email.
   * Each save stops the chain if it fails, so a bad address never ends in a
   * delivery she thinks was emailed. The unpaid-balance check inside
   * markDelivered still runs, with the link already saved behind it.
   */
  const sendGallery = async (url: string, email: string) => {
    setGalleryActive(true);
    if (email && !(await patch({ client_email: email }, 'deliver'))) return;
    if (url !== (portal?.drive_url ?? '') && !(await patch({ drive_url: url }, 'deliver'))) return;
    await markDelivered();
  };

  /** Send the email again, first saving the address when there was none. */
  const emailGallery = async (newEmail: string | null) => {
    setGalleryActive(true);
    // Its own label, not 'client_email': that one is the Client Email field
    // above, whose save must not spin these buttons or land its error here.
    if (newEmail && !(await patch({ client_email: newEmail }, 'gallery_email'))) return;
    await resendDeliveryEmail();
  };

  const markDelivered = async (confirmUnpaid = false) => {
    // Soft guard rail: stop and show the outstanding balance first. We don't
    // block delivery because there are legitimate edge cases (cash
    // hand-off at the shoot, comp gifts, payment plans not tracked in
    // here yet). But she's much more likely to FORGET to log a payment
    // than to genuinely want to deliver unpaid, so confirm first.
    //
    // This matters more than it used to: since the gallery gate landed,
    // this button is what actually releases the photos to the client, so
    // the confirmation is the last step before they can see them.
    //
    // The condition here is deliberately WIDER than the server's, which only
    // refuses on a SIGNED contract. Anything the server would refuse is
    // already confirmed by the time we post, so a 409 surprise is impossible.
    //
    // Charges count towards what is owed, same as the server's check does:
    // delivering over an unpaid parking expense is the same mistake as
    // delivering over an unpaid balance.
    if (
      !confirmUnpaid &&
      portal &&
      // A free booking owes nothing, so there is nothing to confirm.
      !portal.complimentary &&
      portal.contract_total_amount !== null &&
      // Whole cents, the same arithmetic the server's gate uses, tax included
      // when the booking adds it.
      Math.round(portal.paid_to_date * 100) <
        Math.round(
          (bookingOwedTotal(portal.contract_total_amount, portal.charges_total ?? 0, salesTaxModeOf(portal.sales_tax)) ?? 0) * 100,
        )
    ) {
      setUnpaidConfirm(true);
      return;
    }
    setUnpaidConfirm(false);
    setSavingField('deliver');
    setError('');
    try {
      const res = await fetch('/api/admin/portal-deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId, confirmUnpaid }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await reload();
      } else {
        setError(data.error || t.clientDetail.serverErrorStatus(res.status));
      }
    } catch {
      setError(t.common.couldNotReach);
    } finally {
      setSavingField(null);
    }
  };

  /**
   * The places this booking happens in, ABOVE THE EARLY RETURNS.
   *
   * This was a useMemo written inline in the JSX, which is a hook that only
   * runs on the renders that reach it. The two returns below do not, so the
   * hook count changed between the loading render and the loaded one and
   * React threw #310 on every full-mode client: "Something went wrong" on
   * the client screen, for a booking that was perfectly fine underneath.
   *
   * It is the FIRST thing every render does now, because a hook has to run
   * the same number of times whatever the component decides to draw.
   */
  const sessionLocationsValue = useMemo(() => {
    if (!portal) return [];
    // A booking from before the places editor was given its address as a
    // single place with no times, and the contract's time line ("3:00 PM to
    // 6:00 PM (approximately 3 hours)") was never carried over, so Starts and
    // Ends sat empty under a WHEN that showed them. Read with the same parser
    // the New Client form trusts, which returns nothing rather than a guess,
    // and only into a lone place with no times of its own: anything Vero has
    // entered is never overwritten.
    //
    // Only from a line that says AM or PM. The parser reads a bare "4-8" as
    // a 24-hour clock, which suits a form Vero checks before saving and not
    // a screen that shows it as if she had typed it: "2 to 3 hours of
    // coverage" came out as 2:00 AM to 3:00 AM.
    const eventTime =
      typeof portal.contract_variables?.event_time === 'string' ? portal.contract_variables.event_time : '';
    const coverage = /\d\s*[ap]\.?\s?m\b/i.test(eventTime)
      ? parseCoverageWindow(eventTime)
      : { start: null, end: null };
    const times = coverage.start && coverage.end ? { starts_at: to12h(coverage.start), ends_at: to12h(coverage.end) } : null;
    const stored = parseLocations(portal.session_locations);
    if (stored.length) {
      return stored.length === 1 && times && !stored[0].starts_at && !stored[0].ends_at
        ? [{ ...stored[0], ...times }]
        : stored;
    }
    const one = effectiveAddress(portal);
    return one || times ? [{ ...EMPTY_LOCATION, address: one ?? '', ...(times ?? {}) }] : [];
  }, [portal]);

  if (loading && !portal) {
    return (
      <Box maxW="900px" mx="auto" px={{ base: 0, md: 0 }} textAlign="center" py={20}>
        <Text color="gray.500">{t.common.loading}</Text>
      </Box>
    );
  }

  if (!portal) {
    return (
      <Box maxW="900px" mx="auto" px={{ base: 0, md: 0 }}>
        <AdminBackButton onClick={onBack} label={t.common.back} />
        <Text color="red.500" mt={6}>{error || t.clientDetail.couldNotLoad}</Text>
      </Box>
    );
  }

  // The one place this screen decides what is owed:
  //   contract total + charges added after the booking
  //   + Pennsylvania sales tax when the booking adds it
  //   - paid to date.
  // In cents through src/data/sales-tax.ts, like the server's copies.
  const salesTax = salesTaxModeOf(portal.sales_tax);
  const chargesTotal = portal.charges_total ?? 0;
  const amountOwed = bookingOwedTotal(portal.contract_total_amount, chargesTotal, salesTax);
  const salesTaxAmount =
    amountOwed !== null && portal.contract_total_amount !== null
      ? (Math.round(amountOwed * 100) -
          Math.round(portal.contract_total_amount * 100) -
          Math.round(chargesTotal * 100)) / 100
      : 0;
  const balanceRemaining =
    amountOwed !== null
      ? Math.max(Math.round(amountOwed * 100) - Math.round(portal.paid_to_date * 100), 0) / 100
      : null;

  /**
   * Shot for free, for family or friends. A marker, not a price: it changes no
   * balance. Offered at the foot of Payments on every booking, and once it is
   * on it IS the Payments section, because a free booking has nothing to log
   * and a row of $0 figures is exactly what read as unpaid. Same shape as the
   * gallery access row, so the two switches on this screen look alike.
   */
  // Who changed this booking's money and when (migration 052). In all three
  // variants of the Payments section below: a free booking, or one whose total
  // was cleared, still has a money trail worth reading.
  const moneyHistory = (
    <MoneyHistory
      portalId={portalId}
      adminPassword={adminPassword}
      // Anything a money edit changes, so an open history refreshes after the
      // edit that just happened.
      refreshKey={[
        portal?.paid_to_date,
        portal?.charges_total,
        portal?.contract_total_amount,
        portal?.contract_retainer_amount,
        portal?.complimentary,
        portal?.sales_tax,
        payments.length,
        charges.length,
      ].join('|')}
    />
  );

  const complimentaryRow = (
    <Stack
      direction={{ base: 'column', md: 'row' }}
      align={{ base: 'stretch', md: 'center' }}
      justify={{ base: 'flex-start', md: 'space-between' }}
      spacing={{ base: 3, md: 4 }}
    >
      <Box>
        <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
          {t.clientDetail.complimentaryLabel}
        </Text>
        <Text fontSize="sm" color={portal.complimentary ? 'purple.600' : 'gray.500'}>
          {portal.complimentary ? t.clientDetail.complimentaryOn : t.clientDetail.complimentaryOff}
        </Text>
      </Box>
      <Box w={{ base: '100%', md: 'auto' }} flexShrink={0}>
        <CTAButton
          onClick={() => patch({ complimentary: !portal.complimentary }, 'complimentary')}
          variant="outline"
          size="sm"
          isLoading={savingField === 'complimentary'}
          fullWidth={{ base: true, md: false }}
        >
          {portal.complimentary ? t.clientDetail.complimentaryUndo : t.clientDetail.complimentaryMark}
        </CTAButton>
      </Box>
    </Stack>
  );
  /**
   * Money owed BACK, which no screen on this system has ever shown.
   *
   * balanceRemaining floors at zero, so an overpaid booking has always read
   * exactly like a settled one. Two are overpaid right now, by $70 and by $30.
   * Whole cents, because a float comparison here reports a booking settled to
   * the cent as owing a fraction of one.
   */
  const overpaidBy =
    amountOwed !== null
      ? Math.max(Math.round(portal.paid_to_date * 100) - Math.round(amountOwed * 100), 0) / 100
      : 0;
  /**
   * Summed from the rows, not from paid_to_date, because paid_to_date is
   * exactly the number a tip is kept out of (migration 043). This is the only
   * place on this screen tips are totalled, and it never feeds the balance.
   */
  const tipsTotal = payments
    .filter((p) => p.kind === 'tip')
    .reduce((sum, p) => sum + p.amount, 0);
  const galleryDaysLeft = daysUntil(portal.gallery_expires_at);

  /**
   * Was the retainer paid? Payments are not tagged as retainer or balance,
   * so it is read the way the contract reads it: the retainer is the first
   * money in, and it is covered once what has been paid reaches it.
   */
  const retainerAmount = portal.complimentary ? 0 : Number(portal.contract_retainer_amount ?? 0);
  const paidSoFar = Number(portal.paid_to_date ?? 0);
  const retainerState: { label: string; tone: 'good' | 'warn' | 'muted' } =
    retainerAmount <= 0
      ? { label: '', tone: 'muted' }
      : paidSoFar >= retainerAmount
        ? { label: t.clientDetail.retainerPaid, tone: 'good' }
        : paidSoFar > 0
          ? { label: t.clientDetail.retainerPartly(formatMoney(paidSoFar)), tone: 'warn' }
          : { label: t.clientDetail.retainerNotPaid, tone: 'warn' };

  /** The four money figures, on Overview and at the top of Payments. */
  const moneyStatsGrid = portal.contract_total_amount === null || portal.complimentary ? null : (
  <SimpleGrid columns={{ base: 2, md: 4 }} spacing={{ base: 4, md: 6 }} data-testid="payment-stats">
    <Stat
      label={t.clientDetail.statTotal}
      value={formatMoney(portal.contract_total_amount)}
      note={[
        chargesTotal > 0 ? t.clientDetail.plusCharges(formatMoney(chargesTotal)) : null,
        salesTaxAmount > 0 ? t.clientDetail.plusTax(formatMoney(salesTaxAmount)) : null,
      ]
        .filter(Boolean)
        .join(' · ') || undefined}
    />
    <Stat
      label={t.clientDetail.statRetainer}
      value={retainerAmount > 0 ? formatMoney(retainerAmount) : t.clientDetail.retainerNone}
      note={retainerAmount > 0 ? retainerState.label : undefined}
      noteTone={retainerState.tone}
    />
    <Stat label={t.clientDetail.statPaid} value={formatMoney(portal.paid_to_date)} />
    <Stat
      label={t.clientDetail.statRemaining}
      value={formatMoney(balanceRemaining)}
      emphasize
      note={
        cardPricingOf(portal.card_pricing) === 'dual' && balanceRemaining !== null && balanceRemaining > 0
          ? t.clientDetail.remainingByCardShort(formatMoney(cardAmountFor(balanceRemaining, 'dual')))
          : undefined
      }
    />
  </SimpleGrid>
  );

  /**
   * THE STATUS TRACKER AND WHAT NEEDS VERO (2026-10-25). Both read the same
   * facts the rest of the page shows; nothing here is stored. The steps are
   * the client portal's own five, so Vero and the client see one story.
   */
  const isFull = portal.mode === 'full';
  const signed = portal.contract_status === 'signed';
  const sessionIn = daysUntil(portal.event_date);
  const sessionPast = sessionIn !== null && sessionIn < 0;
  const hasPrice = portal.contract_total_amount !== null && !portal.complimentary;
  const retainerDue = hasPrice && retainerAmount > 0 && paidSoFar < retainerAmount;
  const balanceDue = hasPrice && balanceRemaining !== null && balanceRemaining > 0;
  const trackerSteps: TrackerStep[] = [
    ...(isFull
      ? [{
          key: 'contract',
          label: t.clientDetail.stepContract,
          detail: signed ? t.clientDetail.stepSigned : t.clientDetail.stepNotSigned,
          state: (signed ? 'done' : 'action') as TrackerStep['state'],
          tab: 'contract' as ClientTab,
        }]
      : []),
    ...(hasPrice && retainerAmount > 0
      ? [{
          key: 'retainer',
          label: t.clientDetail.stepRetainer,
          detail: retainerDue ? t.clientDetail.stepNotReceived(formatMoney(retainerAmount)) : t.clientDetail.stepPaid,
          state: (!retainerDue ? 'done' : signed || !isFull ? 'action' : 'waiting') as TrackerStep['state'],
          tab: 'payments' as ClientTab,
        }]
      : []),
    {
      key: 'session',
      label: t.clientDetail.stepSession,
      detail:
        sessionIn === null
          ? t.clientDetail.stepNoDate
          : sessionIn < 0
            ? t.clientDetail.stepHappened
            : sessionIn === 0
              ? t.clientDetail.stepToday
              : t.clientDetail.stepInDays(sessionIn),
      state: sessionPast ? 'done' : 'waiting',
      tab: 'overview',
    },
    ...(hasPrice
      ? [{
          key: 'balance',
          label: t.clientDetail.stepBalance,
          detail: balanceDue ? t.clientDetail.stepLeft(formatMoney(balanceRemaining ?? 0)) : t.clientDetail.stepPaidInFull,
          state: (!balanceDue ? 'done' : sessionPast ? 'action' : 'waiting') as TrackerStep['state'],
          tab: 'payments' as ClientTab,
        }]
      : []),
    {
      key: 'photos',
      label: t.clientDetail.stepPhotos,
      detail: portal.gallery_delivered_at ? t.clientDetail.stepDelivered : t.clientDetail.stepNotDelivered,
      state: portal.gallery_delivered_at ? 'done' : sessionPast ? 'action' : 'waiting',
      tab: 'gallery',
    },
  ];
  const logPaymentNow = () => {
    setOpenMoneyForm('payment');
    openTab('payments');
  };
  /**
   * Send follow-up (2026-10-26): the Assistant asked for a draft about THIS
   * booking, told where the client's other bookings stand, so a two-session
   * client is never chased for the one already done.
   */
  const followUpFor = (reason: FollowUpReason, amount: number) => {
    const others = (portal.same_client_bookings ?? []).map((b) => ({
      session: typeLabel(b.contract_template_key ?? b.session_type).toLowerCase() || 'session',
      date: longEventDate(b.event_date),
      status: standingInWords({
        id: b.id,
        mode: 'full',
        session_type: b.session_type,
        client_display_name: b.client_display_name,
        client_email: portal.client_email,
        event_date: b.event_date,
        contract_status: (b.contract_status ?? 'none') as AdminPortalSummary['contract_status'],
        contract_signed_at: null,
        contract_total_amount: b.contract_total_amount ?? null,
        contract_retainer_amount: b.contract_retainer_amount == null ? null : Number(b.contract_retainer_amount),
        paid_to_date: Number(b.paid_to_date ?? 0),
        charges_total: b.charges_total ?? 0,
        complimentary: b.complimentary ?? false,
        sales_tax: salesTaxModeOf(b.sales_tax),
        drive_url: null,
        gallery_delivered_at: b.gallery_delivered_at ?? null,
        gallery_expires_at: null,
        gallery_password: '',
        gallery_enabled: true,
        pending_invite: false,
        created_at: '',
      }),
    }));
    return followUpPrompt({
      name: portal.client_display_name || portal.client_email || 'this client',
      reason,
      amount: amount > 0 ? formatMoney(amount) : null,
      eventDate: longEventDate(portal.event_date),
      invitePending: Boolean(portal.setup_token),
      session: typeLabel(portal.contract_template_key ?? portal.session_type).toLowerCase() || null,
      others,
    });
  };
  const followUpAction = (reason: FollowUpReason, amount: number) =>
    onFollowUp && portal.client_email
      ? [{ label: t.clientDetail.actFollowUp, onClick: () => void onFollowUp(portal.id, followUpFor(reason, amount)), icon: FaPaperPlane }]
      : [];
  // When she last wrote to them, under each thing to chase.
  const lastContactLine =
    followUpState(portal.last_contact_at) === 'today'
      ? t.clientDetail.followedUpToday
      : portal.last_contact_at
        ? t.clientDetail.lastMessageSent(formatDate(portal.last_contact_at))
        : t.clientDetail.noMessageYet;
  const withLast = (detail?: string) => [detail, lastContactLine].filter(Boolean).join(' ');
  const attention: AttentionItem[] = [
    ...(retainerDue && (signed || !isFull)
      ? [{
          key: 'retainer',
          title: t.clientDetail.attnRetainer(formatMoney(retainerAmount)),
          detail: withLast(
            signed && portal.contract_signed_at ? t.clientDetail.attnRetainerDetail(formatDate(portal.contract_signed_at)) : undefined,
          ),
          actions: [...followUpAction('deposit', retainerAmount), { label: t.clientDetail.logPaymentButton, onClick: logPaymentNow, icon: FaPlus }],
        }]
      : []),
    ...(isFull && !signed
      ? [{
          key: 'contract',
          title: t.clientDetail.attnUnsigned,
          detail: withLast(portal.setup_token ? t.clientDetail.attnUnsignedInvite : t.clientDetail.attnUnsignedDetail),
          actions: [...followUpAction('unsigned', retainerAmount), { label: t.clientDetail.actOpenContract, onClick: () => openTab(portal.setup_token ? 'settings' : 'contract') }],
        }]
      : []),
    ...(balanceDue && sessionPast
      ? [{
          key: 'balance',
          title: t.clientDetail.attnBalance(formatMoney(balanceRemaining ?? 0)),
          detail: withLast(t.clientDetail.attnBalanceDetail),
          actions: [...followUpAction('balance', balanceRemaining ?? 0), { label: t.clientDetail.logPaymentButton, onClick: logPaymentNow, icon: FaPlus }],
        }]
      : []),
    ...(sessionPast && !portal.gallery_delivered_at
      ? [{
          key: 'photos',
          title: t.clientDetail.attnPhotos,
          detail: t.clientDetail.attnPhotosDetail,
          actions: [{ label: t.clientDetail.actOpenGallery, onClick: () => openTab('gallery') }],
        }]
      : []),
  ];

  /** Insurance shows with the payments once it is in play, and waits under More options until then. */
  const insuranceInPlay = Boolean(portal.insurance_status && portal.insurance_status !== 'none');
  const insuranceBlock = (
    <AdminClientInsurance
      portalId={portalId}
      adminPassword={adminPassword}
      state={portal as unknown as InsuranceState}
      contractSigned={portal?.contract_status === 'signed'}
      retainerPaid={retainerAmount > 0 ? paidSoFar >= retainerAmount : paidSoFar > 0}
      onSaved={reload}
    />
  );

  /**
   * Pennsylvania sales tax for this booking: added on top, included in a
   * grandfathered price, or not a PA sale at all (src/data/sales-tax.ts).
   *
   * Once the contract is signed, tax can no longer be added or taken off,
   * because it is part of the price the client agreed to, and the server
   * refuses it the same way. Moving between the other two stays open: that
   * only decides whether the sale is reported to Pennsylvania.
   */
  const salesTaxLocked = portal.contract_status === 'signed';
  const salesTaxRow = (
    <Box>
      <Text as="label" htmlFor="sales-tax-mode" display="block" fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
        {t.clientDetail.salesTaxLabel}
      </Text>
      <Select
        id="sales-tax-mode"
        value={salesTax}
        size="sm"
        bg="white"
        maxW={{ base: '100%', md: '440px' }}
        isDisabled={savingField === 'sales_tax'}
        focusBorderColor="brand.accent"
        onChange={(e) => {
          const next = e.target.value;
          if (isSalesTaxMode(next) && next !== salesTax) void patch({ sales_tax: next }, 'sales_tax');
        }}
      >
        {SALES_TAX_MODES.map((m) => (
          <option key={m} value={m} disabled={salesTaxLocked && (m === 'added') !== (salesTax === 'added')}>
            {t.clientDetail.salesTaxModes[m]}
          </option>
        ))}
      </Select>
      <Text fontSize="xs" color="gray.500" mt={1.5}>
        {t.clientDetail.salesTaxHelp[salesTax]}
        {salesTaxLocked ? ` ${t.clientDetail.salesTaxLocked}` : ''}
      </Text>
    </Box>
  );

  return (
    <DirtyCtx.Provider value={markDirty}>
    <Box maxW="900px" mx="auto" px={{ base: 0, md: 0 }}>
      {/* ONE band: the way out, who this is, and where she is in the list.
          Back used to sit alone in its own row above a VStack with no
          background, so the first painted surface on the screen was the
          summary card far below and the two read as unrelated panels. */}
      {/* THE STRIP. Everything that is always true about this booking, on one
          dark band: who, where in the list, and the four states that decide
          what happens next.

          It replaces a stack that spent four separate rows on the same facts,
          a kicker, an h1, a meta line and a badge row, and it carries no
          decorative top padding: the shell above already supplies the safe
          area, and the owner asked specifically for the dead space over the
          name to go.

          Nothing in the chip row is fixed width, which is what survives
          Russian. "Галерея не отправлена" simply takes another line. */}
      {/* Every session this client has, above the record because it picks
          WHICH record (2026-10-23). Shown only when there is another. */}
      {(portal.same_client_bookings?.length ?? 0) > 0 && (
        <ClientSessionsStrip portal={portal} onOpenClient={onOpenClient} />
      )}

      <ClientHeader
        portal={portal}
        onBack={handleBack}
        onPrev={onPrev}
        onNext={onNext}
        onEmail={onEmailClient ? () => void emailClient() : undefined}
        onPreviewPortal={portal.mode === 'full' ? () => setPortalPreviewOpen(true) : undefined}
        overpaidBy={overpaidBy}
        steps={trackerSteps}
        tab={tab}
        onTab={openTab}
        tabs={[
          { key: 'overview', label: t.clientDetail.tabOverview, icon: FaHome },
          { key: 'payments', label: t.clientDetail.tabPayments, icon: FaClipboardList },
          ...(portal.mode === 'full' ? [{ key: 'contract' as ClientTab, label: t.clientDetail.tabContract, icon: FaFileSignature }] : []),
          { key: 'gallery', label: t.clientDetail.tabGallery, icon: FaImages },
          { key: 'info', label: t.clientDetail.tabInfo, icon: FaUser },
          ...(portal.mode === 'full' || adminLevel === 'super' ? [{ key: 'settings' as ClientTab, label: t.clientDetail.tabSettings, icon: FaCog }] : []),
        ]}
      />

      {leaveConfirm && hasUnsaved && (
        <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm" p={4} mt={2} mb={4}>
          <Text fontSize="sm" fontWeight="500" color="orange.800" mb={1}>
            {t.clientDetail.unsavedHeading}
          </Text>
          <Text fontSize="sm" color="orange.900" fontWeight="300" mb={4}>
            {t.clientDetail.unsavedBody(unsavedNames.join(', '))}
          </Text>
          {/* column-reverse on mobile keeps the destructive action off the top
              of the tap zone, same as the Danger Zone and the unpaid panel. */}
          <Stack direction={{ base: 'column-reverse', md: 'row' }} spacing={2}>
            <CTAButton onClick={() => setLeaveConfirm(false)} variant="ghost" size="sm">
              {t.clientDetail.unsavedStay}
            </CTAButton>
            <CTAButton onClick={onBack} variant="danger" size="sm">
              {t.clientDetail.unsavedLeave}
            </CTAButton>
          </Stack>
        </Box>
      )}

      {error && (
        <Box bg="red.50" border="1px solid" borderColor="red.200" borderRadius="sm" p={3} mb={4}>
          <Text fontSize="sm" color="red.700">{error}</Text>
        </Box>
      )}

      {portal.archived_at && (
        <ArchivedBanner
          portalId={portalId}
          archivedAt={portal.archived_at}
          adminPassword={adminPassword}
          onChanged={reload}
        />
      )}

      <Box display={tab === 'overview' ? 'block' : 'none'} data-testid="panel-overview">
        <AttentionCard items={attention} />
        {moneyStatsGrid && (
          <Section title={t.clientDetail.overviewMoney} icon={FaClipboardList} hue="green">
            <VStack align="stretch" spacing={4}>
              {moneyStatsGrid}
              <Box>
                <CTAButton onClick={() => openTab('payments')} variant="outline" size="sm">
                  {t.clientDetail.actOpenPayments}
                </CTAButton>
              </Box>
            </VStack>
          </Section>
        )}
      </Box>

      <Box display={tab === 'payments' ? 'block' : 'none'} data-testid="panel-payments">

      {/* ─── Payments section. Surfaces whenever a total is on the
            books, full-mode portals always have one; simple-mode rows
            have one only when Vero entered totals at creation. ─── */}
      {/* The whole Payments section is gated on a total existing, and the box
          that sets one lives in the LAST section of the screen. So logging a
          Zelle on a booking with no total meant scrolling to the bottom,
          typing a total, saving, waiting for a full reload, and scrolling back
          up to a section that had only just appeared. Ten of eighteen real
          bookings are gallery-only and four of those carry no total at all, so
          this is the common case, not an edge one. Set it from here instead. */}
      {portal.complimentary && (
        <Section title={t.clientDetail.sectionPayments} icon={FaClipboardList} hue="green">
          <VStack align="stretch" spacing={3}>
            {complimentaryRow}
            {moneyHistory}
          </VStack>
        </Section>
      )}

      {!portal.complimentary && portal.contract_total_amount === null && (
        <Section title={t.clientDetail.sectionPayments} icon={FaClipboardList} hue="green">
          <VStack align="stretch" spacing={3}>
            {/* First, on a booking with no price: a free one is the likeliest
                reason there is none, and at the bottom, under the Total box
                and the tax row, it went unfound (2026-10-19). */}
            {complimentaryRow}
            <Text fontSize="sm" color="gray.600">
              {t.clientDetail.noTotalYetHelp}
            </Text>
            <InlineField
              label={t.clientDetail.totalAmountLabel}
              type="text"
              value=""
              placeholder="0"
              helpText={t.clientDetail.totalAmountHelp}
              saving={savingField === 'contract_total_amount'}
              validate={(v) => {
                const parsed = parseMoneyInput(v);
                if (parsed === 'invalid') return t.clientDetail.amountInvalid;
                // Clearing an already-empty field is not an edit. Without this
                // the Save button offers to do nothing.
                if (parsed === null) return t.clientDetail.amountInvalid;
                return null;
              }}
              onSave={(v) => {
                const amount = parseMoneyInput(v);
                if (amount === 'invalid' || amount === null) return Promise.resolve(false);
                return patch({ contract_total_amount: amount }, 'contract_total_amount');
              }}
            />
            {salesTaxRow}
            {moneyHistory}
          </VStack>
        </Section>
      )}

      {!portal.complimentary && portal.contract_total_amount !== null && (
        <Section title={t.clientDetail.sectionPayments} icon={FaClipboardList} hue="green">
          <VStack align="stretch" spacing={5} data-testid="payments-section">
            {/* THE FOUR NUMBERS, large, in the order money moves: what the
                booking costs, what was due up front, what has come in, what is
                left (2026-10-25). The retainer used to be missing here and
                sat in a locked field at the bottom of Details, so "was the
                retainer paid?" meant scrolling the whole page and then doing
                the sum. Tax and charges are notes under Total, because they
                are part of what is owed, not separate things to chase. */}
            {moneyStatsGrid}

            {/* Only when there is one. A permanent "Tips $0" on every booking
                reads as a prompt to go and ask for one. */}
            {tipsTotal > 0 && (
              <Text fontSize="sm" color="gray.600">
                {t.clientDetail.statTips}: {formatMoney(tipsTotal)}. {t.clientDetail.tipNotInBalance}
              </Text>
            )}

            {/* The forms open on demand. They used to sit open, one under the
                other, and pushed the history (the thing she came to read) down
                by a full screen. */}
            <Flex gap={2} wrap="wrap">
              <CTAButton
                onClick={() => setOpenMoneyForm(openMoneyForm === 'payment' ? null : 'payment')}
                icon={FaPlus}
                variant={openMoneyForm === 'payment' ? 'solid' : 'outline'}
                size="sm"
              >
                {t.clientDetail.logPaymentButton}
              </CTAButton>
              <CTAButton
                onClick={() => setOpenMoneyForm(openMoneyForm === 'charge' ? null : 'charge')}
                icon={FaPlus}
                variant={openMoneyForm === 'charge' ? 'solid' : 'outline'}
                size="sm"
              >
                {t.clientDetail.addChargeButton}
              </CTAButton>
            </Flex>
            {openMoneyForm === 'payment' && (
              <AddPaymentForm
                portalId={portalId}
                adminPassword={adminPassword}
                onAdded={() => {
                  setOpenMoneyForm(null);
                  reload();
                }}
                remaining={balanceRemaining}
              />
            )}
            {openMoneyForm === 'charge' && (
              <AddChargeForm
                portalId={portalId}
                adminPassword={adminPassword}
                onAdded={() => {
                  setOpenMoneyForm(null);
                  reload();
                }}
              />
            )}

            <Box>
              <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={2}>
                {t.clientDetail.paymentsLogged}
              </Text>
              {payments.length > 0 ? (
                <VStack align="stretch" spacing={2}>
                  {payments.map((p) => (
                    <PaymentRow
                      key={p.id}
                      entry={p}
                      portalId={portalId}
                      adminPassword={adminPassword}
                      onDeleted={reload}
                    />
                  ))}
                </VStack>
              ) : (
                <Text fontSize="sm" color="gray.500" data-testid="no-payments">
                  {t.clientDetail.noPaymentsYet}
                </Text>
              )}
            </Box>

            {/* Charges: money owed rather than money in. Every line here is
                printed in the client's portal with its reason and note. */}
            {charges.length > 0 && (
              <Box>
                <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={2}>
                  {t.clientDetail.chargesHistory}
                </Text>
                <VStack align="stretch" spacing={2}>
                  {charges.map((c) => (
                    <ChargeRow
                      key={c.id}
                      entry={c}
                      portalId={portalId}
                      adminPassword={adminPassword}
                      onDeleted={reload}
                    />
                  ))}
                </VStack>
              </Box>
            )}

            {/* Event insurance stays in view once it is in play; until then
                it waits with the other rarely used settings below. */}
            {insuranceInPlay && insuranceBlock}

            <Box borderTop="1px solid" borderColor="gray.100" pt={3}>
              <CTAButton
                onClick={() => setMoneyMoreOpen((v) => !v)}
                variant="ghost"
                size="sm"
                icon={moneyMoreOpen ? FaChevronUp : FaChevronDown}
              >
                {moneyMoreOpen ? t.clientDetail.fewerMoneyOptions : t.clientDetail.moreMoneyOptions}
              </CTAButton>
              {moneyMoreOpen && (
                <VStack align="stretch" spacing={5} mt={4} data-testid="money-more">
                  {!insuranceInPlay && insuranceBlock}
                  {salesTaxRow}
                  {complimentaryRow}
                  {moneyHistory}
                </VStack>
              )}
            </Box>
          </VStack>
        </Section>
      )}

      </Box>

      <Box display={tab === 'contract' ? 'block' : 'none'} data-testid="panel-contract">
      {/* ─── Contract section (full-mode only) ─── */}
      {portal.mode === 'full' && (
        <Section title={t.clientDetail.sectionContract} icon={FaFileSignature} hue="orange">
          <VStack align="stretch" spacing={3}>
            {/* Status label + signed-PDF CTA, same stacking pattern so
                the "View Signed Copy" button doesn't orphan below. */}
            <Stack
              direction={{ base: 'column', md: 'row' }}
              align={{ base: 'stretch', md: 'center' }}
              justify={{ base: 'flex-start', md: 'space-between' }}
              spacing={{ base: 3, md: 4 }}
            >
              <Box>
                <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
                  {t.clientDetail.status}
                </Text>
                {/* There are six contract types now, and each one is worded
                    differently. "Pending signature" on its own no longer says
                    WHICH contract is pending, so the type rides next to the
                    status instead of only being visible inside the PDF. */}
                <HStack spacing={2} flexWrap="wrap">
                  <ContractBadge status={portal.contract_status} signedAt={portal.contract_signed_at} />
                  <Badge colorScheme="gray" variant="outline" fontSize="2xs">
                    {typeLabel(portal.contract_template_key)}
                  </Badge>
                </HStack>
              </Box>
              {portal.contract_status === 'signed' && portal.contract_signed_pdf_available && (
                <Box w={{ base: '100%', md: 'auto' }}>
                  <ViewSignedPdfButton portalId={portalId} adminPassword={adminPassword} />
                </Box>
              )}
            </Stack>

            {/* The session type is a label (the kicker above, the Clients list,
                the calendar). The contract type is what the contract was
                actually rendered from. The two are written together now, but
                rows predating that, and rows whose label was edited by hand,
                can still disagree, and a page whose heading reads "portrait"
                while it quietly holds a wedding contract is the worst version
                of this. Saying so beats hoping nobody looks. */}
            {portal.contract_status === 'pending' &&
              portal.session_type &&
              portal.session_type !== portal.contract_template_key &&
              // Other / Custom is the one type whose label is SUPPOSED to
              // differ: the create form files the booking under whatever Vero
              // typed in Session Label ("newborn", "branding") while the
              // contract renders from the generic session template. Without
              // this, every Other booking accused itself of a mismatch and
              // told her to overwrite the label that made it an Other booking.
              !templateSpecFor(portal.contract_template_key)?.allowsCustomLabel && (
                <Box p={3} bg="yellow.50" border="1px solid" borderColor="yellow.200" borderRadius="sm">
                  <Text fontSize="xs" color="yellow.800">
                    {/* "filed under X" rather than "a X shoot": the label is a
                        raw stored word, and "a engagement shoot" is what the
                        article version prints for half of them. */}
                    {t.clientDetail.typeMismatchWarning(
                      portal.session_type,
                      typeLabel(portal.contract_template_key),
                    )}
                  </Text>
                </Box>
              )}

            {/* The column moved and the contract did not.
                Rescheduling patches the event_date COLUMN, which moves the
                header, the Clients list and the calendar. The contract prints
                {{event_date}}, a variable, and a signed contract is frozen, so
                the two genuinely disagree and no editor on this screen can
                reconcile them. Saying so beats letting her believe a
                reschedule reached the paperwork. Unsigned bookings never get
                here: the server now keeps the variable in step on every
                event_date patch. */}
            {portal.contract_status === 'signed' &&
              portal.contract_variables?.event_date &&
              portal.event_date &&
              contractDateString(portal.event_date) !== portal.contract_variables.event_date && (
                <Box p={3} bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm">
                  <Text fontSize="xs" color="orange.800">
                    {t.clientDetail.contractDateDrift(
                      portal.contract_variables.event_date,
                      formatDate(portal.event_date),
                    )}
                  </Text>
                </Box>
              )}

            {/* The address the CLIENT agreed to, as text. No map links.
                It had three of its own, reading contract_variables while the
                Directions button at the top of the screen reads the
                session_location column. Those two are deliberately separate,
                so she can correct a venue the morning of a shoot without
                touching a frozen contract, which means they are EXPECTED to
                diverge. Two sets of live map buttons on one screen pointing
                at different places, with nothing saying which was current,
                is a way to drive to the wrong wedding.
                The contract value stays visible because it is what was
                agreed. It just stops offering a second route out of the
                building. */}
            {(portal.contract_variables?.event_location ?? '').trim() && (
              <Box>
                <Text fontSize="2xs" fontWeight="500" textTransform="uppercase"
                      letterSpacing="0.18em" color="gray.500" mb={1}>
                  {t.clientDetail.contractAddressLabel}
                </Text>
                <Text fontSize="sm" color="gray.700" fontWeight="300">
                  {portal.contract_variables!.event_location}
                </Text>
                {/* Only when it differs from where she will actually drive.
                    Same orange note the contract DATE uses eighteen lines up,
                    for the same reason. */}
                {effectiveAddress(portal) !== portal.contract_variables!.event_location.trim() && (
                  <Box mt={2} p={3} bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm">
                    <Text fontSize="xs" color="orange.800">
                      {t.clientDetail.contractAddressDrift(effectiveAddress(portal))}
                    </Text>
                  </Box>
                )}
              </Box>
            )}

            {/* While the contract is pending, expose the same variable
                fields that were used at creation. Saving re-renders the
                contract body. Once signed, the contract is frozen and
                this block disappears (the signed PDF link lives in the
                client portal view itself). */}
            {portal.contract_status === 'pending' && (
              <EditContractVariables
                portal={portal}
                adminPassword={adminPassword}
                onSaved={reload}
              />
            )}
          </VStack>
        </Section>
      )}


      </Box>

      <Box display={tab === 'gallery' ? 'block' : 'none'} data-testid="panel-gallery">
      {/* ─── Gallery section ─── */}
      <Section title={t.clientDetail.sectionPhotoGallery} icon={FaImages} hue="purple">
        <VStack align="stretch" spacing={4}>
          {/* What the client sees at the top of their gallery, drawn by the
              SAME components the gallery page uses (GalleryHeading.tsx) from
              the same fields, so it cannot disagree with the real page. Vero
              asked to see it here rather than open the portal to check
              (2026-10-19). */}
          <Box data-testid="gallery-preview">
            <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={2}>
              {t.clientDetail.galleryPreviewLabel}
            </Text>
            <Box
              border="1px solid"
              borderColor="gray.200"
              borderRadius="md"
              bg="white"
              py={6}
              px={4}
              textAlign="center"
              sx={{ zoom: 0.8 }}
            >
              <GalleryTitle heading={galleryHeading(portal.gallery_title, welcomeNames(portal.client_display_name, portal.partner_1_first_name, portal.partner_2_first_name))} />
              {portal.gallery_expires_at && (
                <ExpiryRibbon expiresAt={portal.gallery_expires_at} footnote="Contact Veronika if you need it extended." />
              )}
            </Box>
          </Box>
          <InlineField
            label={t.clientDetail.galleryTitleLabel}
            value={portal.gallery_title ?? ''}
            placeholder={t.clientDetail.galleryTitlePlaceholder}
            helpText={t.clientDetail.galleryTitleHelp(
              galleryHeading(null, welcomeNames(portal.client_display_name, portal.partner_1_first_name, portal.partner_2_first_name)),
            )}
            saving={savingField === 'gallery_title'}
            onSave={(v) => patch({ gallery_title: v }, 'gallery_title')}
          />
          {portal.gallery_delivered_at ? (
            // Delivered: the link can still be corrected (a wrong folder),
            // which changes what the client sees without sending anything.
            <InlineField
              label={t.clientDetail.driveUrlLabel}
              value={portal.drive_url ?? ''}
              placeholder={t.clientDetail.driveUrlPlaceholder}
              helpText={t.clientDetail.driveUrlHelp}
              saving={savingField === 'drive_url'}
              onSave={(v) => patch({ drive_url: v }, 'drive_url')}
            />
          ) : (
            <SendGallery
              driveUrl={portal.drive_url ?? ''}
              clientEmail={portal.client_email ?? ''}
              busy={savingField === 'deliver' || savingField === 'drive_url'}
              onSend={sendGallery}
              onSaveOnly={(url) => { setGalleryActive(true); return patch({ drive_url: url }, 'drive_url'); }}
            />
          )}

          {/* Once the gallery URL is set, surface the client-facing
              delivery link, /portal/pass with the password encoded
              so Vero can verify the actual surface her clients see,
              not the raw Drive folder. */}
          {portal.drive_url && (
            <Flex align="center" gap={2} wrap="wrap">
              <CTAButton
                href={
                  `/portal/pass?password=${encodeURIComponent(portal.gallery_password)}` +
                  // Undelivered galleries are withheld from the client, so
                  // without this the preview would show Vero the withheld
                  // notice instead of the gallery she is about to release.
                  (portal.gallery_preview_token
                    ? `&preview=${encodeURIComponent(portal.gallery_preview_token)}`
                    : '')
                }
                variant="outline"
                size="sm"
                // The Russian label is 273px of nowrap text, which ran 24px
                // past a 320px screen. Full width on a phone rather than a
                // shorter label: the label is doing real work, and the row it
                // sits in has nothing else competing for the space.
                fullWidth={{ base: true, md: false }}
              >
                <Icon as={FaExternalLinkAlt} boxSize={3} mr={2} />
                {t.clientDetail.previewClientGallery}
              </CTAButton>
              <Text fontSize="xs" color="gray.500" fontWeight="300">
                {t.clientDetail.previewClientGalleryHint}
              </Text>
            </Flex>
          )}


          <AdminPortalPreview
            isOpen={portalPreviewOpen}
            onClose={() => setPortalPreviewOpen(false)}
            portal={portal as unknown as Record<string, unknown>}
            adminPassword={adminPassword}
            payments={payments as unknown as Array<Record<string, unknown>>}
            charges={charges as unknown as Array<Record<string, unknown>>}
          />

          {/* Status label + primary CTA, stacks on mobile so the CTA
              spans full-width instead of orphaning under a wrapped label. */}
          <Stack
            direction={{ base: 'column', md: 'row' }}
            align={{ base: 'stretch', md: 'center' }}
            justify={{ base: 'flex-start', md: 'space-between' }}
            spacing={{ base: 3, md: 4 }}
          >
            <Box>
              <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
                {t.clientDetail.deliveryStatus}
              </Text>
              {portal.gallery_delivered_at ? (
                <HStack spacing={3}>
                  <Badge colorScheme="green" variant="subtle" fontSize="xs">
                    {t.clientDetail.deliveredOn(formatDate(portal.gallery_delivered_at))}
                  </Badge>
                  {portal.gallery_expires_at && (
                    <Text fontSize="sm" color={galleryDaysLeft !== null && galleryDaysLeft < 7 ? 'orange.600' : 'gray.600'}>
                      {galleryDaysLeft !== null && galleryDaysLeft >= 0
                        ? t.clientDetail.daysRemaining(galleryDaysLeft)
                        : t.clientDetail.expired}
                    </Text>
                  )}
                </HStack>
              ) : (
                <Badge colorScheme="gray" variant="subtle" fontSize="xs">
                  {t.clientDetail.notDelivered}
                </Badge>
              )}
              {/* Whether the client was actually TOLD, with the same check the
                  Messages thread shows. The send used to be caught, logged to
                  console and reported as success, so the gallery went out, the
                  client was never told, and the screen showed a clean delivery. */}
              {portal.gallery_delivered_at && (
                portal.client_email ? (
                  portal.delivery_email_id ? (
                    <GalleryEmailStatus
                      emailId={portal.delivery_email_id}
                      sentAt={portal.delivery_email_sent_at ?? null}
                      email={portal.client_email}
                    />
                  ) : (
                    <Text fontSize="2xs" color="orange.700" mt={1}>
                      {t.clientDetail.deliveryEmailNoRecord}
                    </Text>
                  )
                ) : (
                  <Text fontSize="2xs" color="gray.500" mt={1}>
                    {t.clientDetail.deliveryEmailNoAddress}
                  </Text>
                )
              )}
              {portal.gallery_delivered_at && (
                <Box mt={4}>
                  <DeliveredGalleryActions
                    clientEmail={portal.client_email ?? ''}
                    message={deliveryMessageText({
                      mode: portal.mode === 'full' ? 'full' : 'simple',
                      firstName: greetingName(portal.client_display_name, portal.partner_1_first_name),
                      expiresIso: portal.gallery_expires_at,
                      galleryPassword: portal.gallery_password,
                      replyTo: 'message',
                    })}
                    resending={resendingDelivery || savingField === 'gallery_email'}
                    extendOpen={extendOpen}
                    onEmail={emailGallery}
                    onToggleExtend={() => { setGalleryActive(true); setExtendOpen((v) => !v); }}
                    onUndo={() => { setGalleryActive(true); setUndeliverArmed(true); }}
                  />
                </Box>
              )}
              {portal.gallery_delivered_at && undeliverArmed && (
                <Box mt={2} p={3} bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm">
                  <Text fontSize="sm" fontWeight="500" color="orange.900" mb={1}>
                    {t.clientDetail.undeliverTitle}
                  </Text>
                  {/* Two separate sentences on purpose. What it does, then
                      what it cannot do. The second is the one she needs: an
                      email already sent cannot be recalled, and on a
                      gallery-only booking the photos do not even re-hide. */}
                  <Text fontSize="xs" color="orange.800" mb={1}>
                    {portal.mode === 'full'
                      ? t.clientDetail.undeliverBodyFull
                      : t.clientDetail.undeliverBodySimple}
                  </Text>
                  <Text fontSize="xs" color="orange.800" mb={3}>
                    {t.clientDetail.undeliverEmailCaveat}
                  </Text>
                  <Stack direction={{ base: 'column', md: 'row' }} spacing={2}>
                    <CTAButton
                      onClick={undeliverGallery}
                      variant="danger"
                      size="sm"
                      isLoading={undelivering}
                      loadingText={t.clientDetail.saving}
                      fullWidth={{ base: true, md: false }}
                    >
                      {t.clientDetail.undeliverConfirm}
                    </CTAButton>
                    <CTAButton
                      onClick={() => setUndeliverArmed(false)}
                      variant="ghost"
                      size="sm"
                      fullWidth={{ base: true, md: false }}
                    >
                      {t.common.cancel}
                    </CTAButton>
                  </Stack>
                </Box>
              )}
              {/* The only route to a live gallery's expiry. Without it the
                  countdown turned orange and then the gallery went dark with
                  nothing anyone could do about it. */}
              {portal.gallery_delivered_at && portal.gallery_expires_at && extendOpen && (
                <ExtendGallery
                  expiresAt={portal.gallery_expires_at}
                  saving={savingField === 'gallery_expires_at'}
                  onExtend={(iso) => patch({ gallery_expires_at: iso }, 'gallery_expires_at')}
                  onClose={() => setExtendOpen(false)}
                />
              )}
              {galleryActive && error && (
                <Text fontSize="xs" color="red.600" mt={2} data-testid="gallery-error">
                  {error}
                </Text>
              )}
            </Box>
          </Stack>

          {/* Outstanding-balance confirmation. Replaces the button rather
              than sitting beside it, so the only way past it is to read it:
              delivering is what releases the photos to the client now, not
              just an email. Override stays available on purpose. */}
          {unpaidConfirm && balanceRemaining !== null && amountOwed !== null && (
            <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm" p={4}>
              <Text fontSize="sm" fontWeight="500" color="orange.800" mb={1}>
                {t.clientDetail.outstandingHeading}
              </Text>
              <Text fontSize="sm" color="orange.900" fontWeight="300" mb={4}>
                {/* The third number is what is owed in total, charges
                    included, so it matches the Remaining stat below. */}
                {t.clientDetail.outstandingBody(
                  formatMoney(balanceRemaining),
                  formatMoney(portal.paid_to_date),
                  formatMoney(amountOwed),
                )}
              </Text>
              {/* column-reverse on mobile keeps the consequential action off
                  the top of the tap zone, same as the Danger Zone below. */}
              <Stack direction={{ base: 'column-reverse', md: 'row' }} spacing={2}>
                <CTAButton onClick={() => setUnpaidConfirm(false)} variant="ghost" size="sm">
                  {t.common.cancel}
                </CTAButton>
                <CTAButton
                  onClick={() => markDelivered(true)}
                  variant="solid"
                  size="sm"
                  isLoading={savingField === 'deliver'}
                  loadingText={t.clientDetail.delivering}
                >
                  {t.clientDetail.deliverAnyway}
                </CTAButton>
              </Stack>
            </Box>
          )}
        </VStack>
      </Section>

      {/* ─── Gallery Pass section ─── */}
      <Section title={t.clientDetail.sectionGalleryPass} icon={FaKey} hue="teal">
        <VStack align="stretch" spacing={4}>
          {/* Handing the gallery out again. This did not exist: the share
              message lived only on a creation success screen that cannot be
              reached once the record is saved, and there was no clipboard call
              anywhere on this screen. Full-mode clients can re-share from
              their own portal; gallery-only clients cannot, so they are
              precisely the ones who text her asking for the link again. */}
          <ShareGallery
            galleryPassword={portal.gallery_password}
            firstName={greetingName(portal.client_display_name, portal.partner_1_first_name)}
            expiresIso={portal.gallery_expires_at}
          />
          <InlineField
            label={t.clientDetail.passwordLabel}
            value={portal.gallery_password}
            helpText={t.clientDetail.passwordHelp}
            saving={savingField === 'gallery_password'}
            // This password IS the identity for /portal/pass, so changing it
            // invalidates the one-click link inside every delivery email
            // already sent and every link a client forwarded on. It used to be
            // a plain box visually identical to the display-name field, with
            // help text describing what the password does and nothing about
            // what changing it destroys. Note the inversion it sat in: the
            // REVERSIBLE control below it (enable/disable) was a labelled
            // button, and the irreversible one was a bare text input.
            dangerConfirm={{
              title: t.clientDetail.passwordChangeTitle,
              body: t.clientDetail.passwordChangeBody,
              confirmLabel: t.clientDetail.passwordChangeConfirm,
            }}
            onSave={(v) => patch({ gallery_password: v }, 'gallery_password')}
          />
          {/* Access label + toggle, stacks on mobile so the toggle CTA
              takes full row width rather than orphaning. */}
          <Stack
            direction={{ base: 'column', md: 'row' }}
            align={{ base: 'stretch', md: 'center' }}
            justify={{ base: 'flex-start', md: 'space-between' }}
            spacing={{ base: 3, md: 4 }}
          >
            <Box>
              <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
                {t.clientDetail.access}
              </Text>
              <Text fontSize="sm" color={portal.gallery_enabled ? 'green.600' : 'gray.500'}>
                {portal.gallery_enabled ? t.clientDetail.enabled : t.clientDetail.disabled}
              </Text>
            </Box>
            <Box w={{ base: '100%', md: 'auto' }}>
              <CTAButton
                onClick={() => patch({ gallery_enabled: !portal.gallery_enabled }, 'gallery_enabled')}
                variant="outline"
                size="sm"
                isLoading={savingField === 'gallery_enabled'}
                fullWidth={{ base: true, md: false }}
              >
                {portal.gallery_enabled ? t.clientDetail.disable : t.clientDetail.enable}
              </CTAButton>
            </Box>
          </Stack>
        </VStack>
      </Section>

      </Box>

      <Box display={tab === 'info' ? 'block' : 'none'} data-testid="panel-info">
      {/* ─── Editable details (admin can correct typos etc.) ─── */}
      <Section title={t.clientDetail.sectionDetails} icon={FaUser} hue="blue">
        <VStack align="stretch" spacing={4}>
          {/* One client, several sessions (2026-10-22): every full booking on
              this email shares the client's login. The others, with links,
              and the way to add one more without a second account. */}
          {portal.mode === 'full' && portal.client_email && (
            <Box data-testid="client-sessions">
              <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={2}>
                {t.clientDetail.sessionsOnLoginLabel}
              </Text>
              {portal.package_id && portal.regular_amount != null && portal.contract_total_amount != null && (
                <Text fontSize="sm" color="green.700" mb={2} data-testid="package-note">
                  {t.clientDetail.packageNote(formatMoney(portal.regular_amount), formatMoney(portal.contract_total_amount))}
                </Text>
              )}
              {(portal.discount_amount ?? 0) > 0 && portal.regular_amount != null && (
                <Text fontSize="sm" color="green.700" mb={2} data-testid="discount-note">
                  {t.clientDetail.discountNote(
                    portal.discount_label || DEFAULT_DISCOUNT_LABEL,
                    formatMoney(portal.discount_amount ?? 0),
                    formatMoney(portal.regular_amount),
                  )}
                </Text>
              )}
              {(portal.same_client_bookings?.length ?? 0) > 0 ? (
                <Flex gap={2} wrap="wrap" mb={3}>
                  {(portal.same_client_bookings ?? []).map((b) => (
                    <CTAButton key={b.id} onClick={() => onOpenClient?.(b.id)} variant="outline" size="sm">
                      {[typeLabel(b.contract_template_key ?? b.session_type) || b.client_display_name || t.clientDetail.unnamed, b.event_date ? fmtAdminDate(b.event_date, lang) : null].filter(Boolean).join(' · ')}
                    </CTAButton>
                  ))}
                </Flex>
              ) : (
                <Text fontSize="sm" color="gray.500" mb={3}>{t.clientDetail.sessionsOnLoginNone}</Text>
              )}
              {onAddSession && (
                <CTAButton
                  onClick={() =>
                    onAddSession({
                      label: portal.client_display_name || portal.partner_1_full_name || portal.client_email || '',
                      fullName: portal.partner_1_full_name,
                      partnerFullName: portal.partner_2_full_name,
                      email: portal.client_email,
                      phone: portal.client_phone,
                    })
                  }
                  icon={FaPlus}
                  variant="outline"
                  size="sm"
                >
                  {t.clientDetail.addSessionForClient}
                </CTAButton>
              )}
            </Box>
          )}
          <InlineField
            label={t.clientDetail.displayNameLabel}
            value={portal.client_display_name ?? ''}
            helpText={t.clientDetail.displayNameHelp}
            saving={savingField === 'client_display_name'}
            onSave={(v) => patch({ client_display_name: v }, 'client_display_name')}
          />
          {/* What the client is called, on screen and in every email. Stored
              at creation and shown nowhere until 2026-10-19, so "Welcome,
              Megan" on a gallery had no visible field behind it. The help
              line is the actual result, worked out by the same functions the
              emails and the portal use, so what it says is what they see. */}
          <InlineField
            label={t.clientDetail.firstNameLabel}
            value={portal.partner_1_first_name ?? ''}
            helpText={t.clientDetail.greetingPreview(
              greetingName(portal.client_display_name, portal.partner_1_first_name),
              welcomeNames(portal.client_display_name, portal.partner_1_first_name, portal.partner_2_first_name),
            )}
            saving={savingField === 'partner_1_first_name'}
            onSave={(v) => patch({ partner_1_first_name: v }, 'partner_1_first_name')}
          />
          {(portal.partner_2_full_name || portal.partner_2_first_name) && (
            <InlineField
              label={t.clientDetail.partnerFirstNameLabel}
              value={portal.partner_2_first_name ?? ''}
              helpText={t.clientDetail.partnerFirstNameHelp}
              saving={savingField === 'partner_2_first_name'}
              onSave={(v) => patch({ partner_2_first_name: v }, 'partner_2_first_name')}
            />
          )}
          {/* The phone the whole top-of-screen Call button depends on. There
              was no phone number anywhere in this system until now. */}
          <InlineField
            label={t.clientDetail.clientPhoneLabel}
            value={portal.client_phone ?? ''}
            helpText={t.clientDetail.clientPhoneHelp}
            saving={savingField === 'client_phone'}
            onSave={(v) => patch({ client_phone: v }, 'client_phone')}
          />
          {/* Full legal names. Patchable by the server and returned by the
              detail endpoint since they were added, and rendered nowhere, so
              correcting a misspelled surname was impossible from this screen
              although every layer around it supported it. Eight of eighteen
              real bookings carry a partner name that differs from the display
              name. They are not cosmetic: the client's own welcome page greets
              them by these, and the contract's {{client_names}} is composed
              from them. Full mode only, since a gallery-only booking has
              neither a welcome page nor a contract. */}
          {portal.mode === 'full' && (
            <>
              <InlineField
                label={t.clientDetail.partner1Label}
                value={portal.partner_1_full_name ?? ''}
                helpText={t.clientDetail.partnerNameHelp}
                saving={savingField === 'partner_1_full_name'}
                onSave={(v) => patch({ partner_1_full_name: v }, 'partner_1_full_name')}
              />
              <InlineField
                label={t.clientDetail.partner2Label}
                value={portal.partner_2_full_name ?? ''}
                helpText={t.clientDetail.partner2Help}
                saving={savingField === 'partner_2_full_name'}
                onSave={(v) => patch({ partner_2_full_name: v }, 'partner_2_full_name')}
              />
            </>
          )}
          {/* Where the shoot is. On its own column rather than in
              contract_variables, because every gallery-only booking carries a
              default wedding template key, so patching variables there would
              render a wedding contract onto a booking that has no contract.
              Ten of eighteen real bookings are gallery-only and none of them
              had an address at all, which made the Directions button at the
              top of this screen dead for the majority of records. */}
          <SessionLocationsField
            value={sessionLocationsValue}
            saving={savingField === 'session_locations'}
            onSave={(v) => patch({ session_locations: v }, 'session_locations')}
          />
          <InlineField
            label={t.clientDetail.clientEmailLabel}
            value={portal.client_email ?? ''}
            helpText={
              portal.mode === 'simple'
                ? t.clientDetail.clientEmailHelpSimple
                : undefined
            }
            saving={savingField === 'client_email'}
            onSave={(v) => patch({ client_email: v }, 'client_email')}
          />
          <InlineField
            label={t.clientDetail.eventDateLabel}
            type="date"
            // The date part only. event_date is a DATE column, but it reaches
            // the screen as a full timestamp ("2026-10-07T00:00:00.000Z"), and
            // a date input shows nothing at all for anything but YYYY-MM-DD:
            // every booking's Event Date looked empty while the heading, which
            // already cuts at the T (formatDate), showed the date. Clearing that
            // empty-looking box and saving would have wiped a real date.
            value={portal.event_date ? portal.event_date.split('T')[0] : ''}
            saving={savingField === 'event_date'}
            onSave={(v) => patch({ event_date: v }, 'event_date')}
          />
          {/* The field decides which columns it is writing and hands the patch
              over whole, because the two are not always the same value: an
              Other booking is filed under Vero's own word ("newborn") while its
              contract renders from the 'other' template. Sending
              contract_template_key on a row with no pending contract is refused
              server-side, so a gallery-only row sends the label alone and the
              type field it never used stays at its default. */}
          <SessionTypeField
            portal={portal}
            saving={savingField === 'session_type'}
            onSave={(next) => patch(next, 'session_type')}
          />
          {/* Total + Retainer let her retro-fit old gallery-only rows
              with bookkeeping. Once a total is set, the Payments
              section above starts surfacing. Frozen on signed full
              contracts (server enforces). */}
          <InlineField
            label={t.clientDetail.totalAmountLabel}
            type="text"
            value={portal.contract_total_amount?.toString() ?? ''}
            placeholder="0"
            helpText={t.clientDetail.totalAmountHelp}
            // Matches the server's own test exactly. _portal-update refuses
            // both amounts once contract_status is 'signed', and it used to do
            // that silently from the caller's point of view: the Save button
            // stayed, and the refusal rendered in the page-level error box
            // directly under the header, which on this screen is three
            // screenfuls above the Details section she pressed it in.
            readOnly={
              portal.contract_status === 'signed'
                ? { reason: t.clientDetail.frozenBySignedContract }
                : undefined
            }
            saving={savingField === 'contract_total_amount'}
            validate={(v) => (parseMoneyInput(v) === 'invalid' ? t.clientDetail.amountInvalid : null)}
            onSave={(v) => {
              const amount = parseMoneyInput(v);
              if (amount === 'invalid') return Promise.resolve(false);
              return patch({ contract_total_amount: amount }, 'contract_total_amount');
            }}
          />
          <InlineField
            label={t.clientDetail.retainerLabel}
            type="text"
            value={portal.contract_retainer_amount?.toString() ?? ''}
            placeholder="0"
            helpText={t.clientDetail.retainerHelp}
            // Matches the server's own test exactly. _portal-update refuses
            // both amounts once contract_status is 'signed', and it used to do
            // that silently from the caller's point of view: the Save button
            // stayed, and the refusal rendered in the page-level error box
            // directly under the header, which on this screen is three
            // screenfuls above the Details section she pressed it in.
            readOnly={
              portal.contract_status === 'signed'
                ? { reason: t.clientDetail.frozenBySignedContract }
                : undefined
            }
            saving={savingField === 'contract_retainer_amount'}
            validate={(v) => {
              const amount = parseMoneyInput(v);
              if (amount === 'invalid') return t.clientDetail.amountInvalid;
              // The retainer rule (src/data/retainer.ts): at least $50, a multiple of $25.
              const total = Number(portal.contract_total_amount ?? 0);
              const issue = amount === null ? null : retainerProblem(amount, total);
              if (issue === 'floor') return t.newClient.retainerBelowFloor(suggestedRetainer(total));
              if (issue === 'step') return t.newClient.retainerNotRound(suggestedRetainer(total));
              return null;
            }}
            onSave={(v) => {
              const amount = parseMoneyInput(v);
              if (amount === 'invalid') return Promise.resolve(false);
              return patch({ contract_retainer_amount: amount }, 'contract_retainer_amount');
            }}
          />
        </VStack>
      </Section>

      </Box>

      <Box display={tab === 'settings' ? 'block' : 'none'} data-testid="panel-settings">
      {/* ─── Account (full-mode only): onboarding status + tech-support
            actions. Resend invite if they haven't finished welcome,
            override password if they have. ─── */}
      {portal.mode === 'full' && (
        <AccountSection
          portal={portal}
          adminPassword={adminPassword}
          onChanged={reload}
        />
      )}

      {/* ─── Archive (every admin): hide from the list, delete nothing ─── */}
      <ArchiveSection
        portalId={portalId}
        archivedAt={portal.archived_at ?? null}
        adminPassword={adminPassword}
        onChanged={reload}
      />

      {/* ─── Danger zone (super-admin only) ─── */}
      {adminLevel === 'super' && (
        <DangerZone portalId={portalId} adminPassword={adminPassword} onDeleted={onBack} />
      )}
      </Box>
    </Box>
    </DirtyCtx.Provider>
  );
};

// ─── Sub-components ─────────────────────────────────────────────────────

/** The tabs of a client's record (2026-10-25). Each panel stays mounted, so a half typed field survives a tab switch. */
type ClientTab = 'overview' | 'payments' | 'contract' | 'gallery' | 'info' | 'settings';

interface TrackerStep {
  key: string;
  label: string;
  detail: string;
  /** done: finished. action: Vero has to do or chase something. waiting: not due yet. */
  state: 'done' | 'action' | 'waiting';
  tab: ClientTab;
}

/**
 * Where the booking stands, as the five steps the client's own portal shows
 * (Contract, Retainer, Session, Balance, Photos): one connected line of
 * steps, gold when done, the caution colour when Vero has to act, grey when
 * not due yet. Each step opens the tab that deals with it.
 */
function Stepper({ steps, onOpen }: { steps: TrackerStep[]; onOpen: (tab: ClientTab) => void }) {
  return (
    <Flex data-testid="status-tracker" align="flex-start">
      {steps.map((s, i) => {
        const done = s.state === 'done';
        const act = s.state === 'action';
        const leftDone = i > 0 && steps[i - 1].state === 'done';
        return (
          <Box
            key={s.key}
            as="button"
            type="button"
            onClick={() => onOpen(s.tab)}
            data-testid={`step-${s.key}`}
            data-state={s.state}
            flex="1 1 0"
            minW={0}
            position="relative"
            textAlign="center"
            px={1}
            pt={0}
            pb={1}
            borderRadius="md"
            transition="background 0.15s"
            _hover={{ bg: 'brand.surface' }}
            _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '2px' }}
          >
            {/* The line between this step and the one before it, behind the dots. */}
            {i > 0 && (
              <Box
                position="absolute"
                top="15px"
                right="50%"
                w="100%"
                h="2px"
                bg={leftDone ? 'brand.accent' : 'gray.200'}
                zIndex={0}
              />
            )}
            <Flex
              position="relative"
              zIndex={1}
              mx="auto"
              boxSize="32px"
              borderRadius="full"
              align="center"
              justify="center"
              bg={done ? 'brand.accent' : 'white'}
              border="2px solid"
              borderColor={done ? 'brand.accent' : act ? 'brand.caution' : 'gray.300'}
              color={done ? 'white' : act ? 'brand.caution' : 'gray.400'}
            >
              {done ? (
                <Icon as={FaCheck} boxSize={3} />
              ) : (
                <Text fontSize="sm" fontWeight="700" lineHeight="1">{act ? '!' : i + 1}</Text>
              )}
            </Flex>
            <Text
              mt={2}
              fontSize={{ base: '9px', md: '2xs' }}
              fontWeight="500"
              letterSpacing={{ base: '0.08em', md: '0.16em' }}
              textTransform="uppercase"
              color="gray.500"
              noOfLines={1}
            >
              {s.label}
            </Text>
            <Text
              mt={0.5}
              fontSize={{ base: 'xs', md: 'sm' }}
              fontWeight={act ? '600' : '400'}
              color={act ? 'brand.caution' : done ? 'gray.800' : 'gray.500'}
              lineHeight="1.3"
            >
              {s.detail}
            </Text>
          </Box>
        );
      })}
    </Flex>
  );
}

/**
 * THE HEADER (2026-10-26): the one part of the record that does not change
 * between tabs, so it carries everything she reaches for at any moment.
 * Who and when on the left; Directions, Call, Email, Gallery and Preview on
 * the right, the site's own buttons, one style; where the booking stands
 * across the middle; the tabs along its bottom edge, spread across the card
 * so they read as part of it.
 */
function ClientHeader({
  portal,
  onBack,
  onPrev,
  onNext,
  onEmail,
  onPreviewPortal,
  overpaidBy,
  steps,
  tab,
  onTab,
  tabs,
}: {
  portal: PortalDetail;
  onBack: () => void;
  onPrev?: (() => void) | null;
  onNext?: (() => void) | null;
  onEmail?: () => void;
  onPreviewPortal?: () => void;
  overpaidBy: number;
  steps: TrackerStep[];
  tab: ClientTab;
  onTab: (tab: ClientTab) => void;
  tabs: Array<{ key: ClientTab; label: string; icon: IconType }>;
}) {
  const { t, lang } = useAdminLang();
  const [directionsOpen, setDirectionsOpen] = useState(false);
  // The column first, the contract second: session_location is where she
  // actually drives, and gallery-only bookings have no contract at all.
  const address = effectiveAddress(portal);
  // The Directions sheet: the stored list of places, or a one-entry list from
  // the single address, so older records open a navigator exactly as before.
  const sheetLocations = useMemo<SessionLocation[]>(() => {
    const stored = parseLocations(portal.session_locations);
    if (stored.length) return stored;
    return address ? [{ ...EMPTY_LOCATION, address }] : [];
  }, [portal.session_locations, address]);
  const phone = (portal.client_phone ?? '').trim();
  const email = (portal.client_email ?? '').trim();
  const galleryHref = portal.drive_url
    ? `/portal/pass?password=${encodeURIComponent(portal.gallery_password)}` +
      (portal.gallery_preview_token ? `&preview=${encodeURIComponent(portal.gallery_preview_token)}` : '')
    : undefined;
  const time = (typeof portal.contract_variables?.event_time === 'string' ? portal.contract_variables.event_time : '')
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, '');
  const sameDay = (portal.same_date_bookings ?? []).map((b) => b.client_display_name || t.clientDetail.unnamed);

  return (
    <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="md" mb={5} data-testid="client-header">
      <Box px={{ base: 5, md: 7 }} pt={{ base: 3, md: 4 }} pb={{ base: 5, md: 6 }}>
        <Flex align="center" justify="space-between" mb={{ base: 2, md: 3 }}>
          <Box ml={-2}>
            <AdminBackButton onClick={onBack} label={t.common.back} />
          </Box>
          {(onPrev || onNext) && (
            <HStack spacing={1}>
              <IconButton
                aria-label={t.clientDetail.prevClient}
                title={t.clientDetail.prevClient}
                icon={<Icon as={FaChevronLeft} boxSize={3} />}
                onClick={() => onPrev?.()}
                isDisabled={!onPrev}
                size="sm"
                variant="ghost"
                color="gray.500"
                _hover={{ bg: 'brand.surface', color: 'brand.accentText' }}
              />
              <IconButton
                aria-label={t.clientDetail.nextClient}
                title={t.clientDetail.nextClient}
                icon={<Icon as={FaChevronRight} boxSize={3} />}
                onClick={() => onNext?.()}
                isDisabled={!onNext}
                size="sm"
                variant="ghost"
                color="gray.500"
                _hover={{ bg: 'brand.surface', color: 'brand.accentText' }}
              />
            </HStack>
          )}
        </Flex>

        <Flex direction={{ base: 'column', lg: 'row' }} gap={{ base: 5, lg: 8 }} align={{ base: 'stretch', lg: 'flex-start' }}>
          {/* Who, when, where. */}
          <Box flex="1" minW={0}>
            <Text as="h1" m={0} fontSize={{ base: '2xl', md: '3xl' }} fontWeight="300" color="gray.800" lineHeight="1.15" overflowWrap="anywhere">
              {portal.client_display_name || portal.client_email || t.clientDetail.unnamed}
            </Text>
            <Text fontSize={{ base: 'sm', md: 'md' }} color="gray.700" mt={2}>
              {[
                portal.contract_template_key ? typeLabel(portal.contract_template_key) : portal.session_type ?? t.clientDetail.kickerFallback,
                portal.event_date ? formatDate(portal.event_date) : null,
                time || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <VStack align="stretch" spacing={1.5} mt={3} fontSize="sm" color="gray.600">
              <HStack spacing={2.5} align="flex-start">
                <Icon as={FaMapMarkerAlt} boxSize={3.5} color="brand.accent" mt="3px" flexShrink={0} />
                <Text minW={0} color={address ? 'gray.700' : 'gray.400'}>{address || t.clientDetail.summaryNoAddress}</Text>
              </HStack>
              {email && (
                <HStack spacing={2.5}>
                  <Icon as={FaEnvelope} boxSize={3.5} color="brand.accent" flexShrink={0} />
                  <Text minW={0} overflowWrap="anywhere">{email}</Text>
                </HStack>
              )}
              {phone && (
                <HStack spacing={2.5}>
                  <Icon as={FaMobileAlt} boxSize={3.5} color="brand.accent" flexShrink={0} />
                  <Text>{phone}</Text>
                </HStack>
              )}
            </VStack>
            {(portal.complimentary || portal.mode === 'simple' || portal.setup_token || overpaidBy > 0 || sameDay.length > 0) && (
              <Flex flexWrap="wrap" gap={2} mt={3} align="center">
                {portal.complimentary && <HeaderChip tone="info">{t.clientDetail.chipComplimentary}</HeaderChip>}
                {portal.mode === 'simple' && <HeaderChip>{t.clientDetail.badgeGalleryOnly}</HeaderChip>}
                {portal.setup_token && <HeaderChip tone="warn">{t.clientDetail.badgeInvitePending}</HeaderChip>}
                {overpaidBy > 0 && <HeaderChip tone="info">{t.clientDetail.chipOverpaid(formatMoney(overpaidBy))}</HeaderChip>}
                {sameDay.length > 0 && (
                  <Text fontSize="xs" color="gray.500">{t.clientDetail.alsoBookedThisDay(sameDay.join(', '))}</Text>
                )}
              </Flex>
            )}
          </Box>

          {/* Everything she reaches for, on every tab: the site's own buttons,
              one style, one grid. Disabled rather than hidden when there is
              nothing behind one, so they never move. */}
          <SimpleGrid columns={2} spacing={2} w={{ base: '100%', lg: '340px' }} flexShrink={0} data-testid="header-actions">
            <CTAButton onClick={() => setDirectionsOpen(true)} isDisabled={!address} variant="outline" size="sm" icon={FaMapMarkerAlt} fullWidth>
              {t.clientDetail.summaryDirections}
            </CTAButton>
            <CTAButton href={phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : undefined} newTab={false} isDisabled={!phone} variant="outline" size="sm" icon={FaMobileAlt} fullWidth>
              {t.clientDetail.summaryCall}
            </CTAButton>
            <CTAButton
              onClick={email && onEmail ? onEmail : undefined}
              href={email && !onEmail ? `mailto:${email}` : undefined}
              newTab={false}
              isDisabled={!email}
              variant="outline"
              size="sm"
              icon={FaEnvelope}
              fullWidth
            >
              {t.clientDetail.summaryEmail}
            </CTAButton>
            <CTAButton href={galleryHref} isDisabled={!galleryHref} variant="outline" size="sm" icon={FaImages} fullWidth>
              {t.clientDetail.summaryGallery}
            </CTAButton>
            {onPreviewPortal && (
              <Box gridColumn="span 2">
                <CTAButton onClick={onPreviewPortal} variant="solid" size="sm" icon={FaExternalLinkAlt} fullWidth>
                  {t.clientDetail.previewClientPortal}
                </CTAButton>
              </Box>
            )}
          </SimpleGrid>
        </Flex>
      </Box>

      {/* Where the booking stands. */}
      <Box px={{ base: 2, md: 6 }} py={{ base: 4, md: 5 }} borderTop="1px solid" borderColor="gray.100" bg="#fdfcf9">
        <Stepper steps={steps} onOpen={onTab} />
      </Box>

      {/* The tabs, along the bottom edge, spread across the card. */}
      {/* Every tab visible at every width: a grid of three on a phone, one
          row across the card from a tablet up (two columns on a phone so no label is cut). A strip that scrolled sideways
          hid half of them, and the point is that she sees they are there. */}
      <Grid
        id="client-tabs"
        templateColumns={{ base: 'repeat(2, 1fr)', md: `repeat(${tabs.length}, 1fr)` }}
        borderTop="1px solid"
        borderColor="gray.200"
        sx={{ scrollMarginTop: '80px' }}
        data-testid="client-tabs"
      >
        {tabs.map(({ key, label, icon }) => (
          <Box key={key} minW={0} data-testid={`tab-${key}`}>
            <SubTabButton active={tab === key} icon={icon} label={label} onClick={() => onTab(key)} fill />
          </Box>
        ))}
      </Grid>

      <DirectionsSheet locations={sheetLocations} lang={lang} isOpen={directionsOpen} onClose={() => setDirectionsOpen(false)} />
    </Box>
  );
}

interface AttentionItem {
  key: string;
  title: string;
  detail?: string;
  actions: Array<{ label: string; onClick: () => void; icon?: IconType }>;
}

/**
 * What needs Vero, in plain words, with the button that deals with it. A
 * signed contract with no retainer is first: it is a date that is not
 * actually reserved, and on 2026-10-25 one was shot before anyone noticed.
 */
function AttentionCard({ items }: { items: AttentionItem[] }) {
  const { t } = useAdminLang();
  const allSet = items.length === 0;
  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="gray.200"
      borderLeft="4px solid"
      borderLeftColor={allSet ? 'brand.success' : 'brand.caution'}
      borderRadius="md"
      px={{ base: 5, md: 7 }}
      py={{ base: 5, md: 6 }}
      mb={5}
      data-testid={allSet ? 'attention-all-set' : 'attention'}
    >
      <HStack spacing={2.5} mb={allSet ? 0 : 4}>
        <Flex align="center" justify="center" boxSize="26px" borderRadius="md" bg={allSet ? 'green.50' : 'orange.50'} flexShrink={0}>
          {allSet ? (
            <Icon as={FaCheck} boxSize={3} color="brand.success" />
          ) : (
            <Text fontSize="sm" fontWeight="700" color="brand.caution" lineHeight="1">!</Text>
          )}
        </Flex>
        <Text fontSize="xs" fontWeight="500" letterSpacing="0.2em" textTransform="uppercase" color={allSet ? 'brand.success' : 'brand.caution'}>
          {allSet ? t.clientDetail.allSet : t.clientDetail.attentionTitle}
        </Text>
      </HStack>
      {!allSet && (
        <VStack align="stretch" spacing={5} divider={<Box borderTop="1px solid" borderColor="gray.100" />}>
          {items.map((it) => (
            <Flex key={it.key} data-testid={`attention-${it.key}`} direction={{ base: 'column', md: 'row' }} gap={{ base: 3, md: 6 }} align={{ base: 'stretch', md: 'center' }}>
              <Box flex="1" minW={0}>
                <Text fontSize="lg" fontWeight="500" color="gray.800" lineHeight="1.3">{it.title}</Text>
                {it.detail && <Text fontSize="sm" color="gray.600" mt={1}>{it.detail}</Text>}
              </Box>
              {it.actions.length > 0 && (
                <Flex gap={2} wrap="wrap" flexShrink={0} justify={{ base: 'stretch', md: 'flex-end' }}>
                  {it.actions.map((a, i) => (
                    <CTAButton key={a.label} onClick={a.onClick} variant={i === 0 ? 'solid' : 'outline'} size="sm" icon={a.icon} fullWidth={{ base: true, md: false }}>
                      {a.label}
                    </CTAButton>
                  ))}
                </Flex>
              )}
            </Flex>
          ))}
        </VStack>
      )}
    </Box>
  );
}

// (BackLink removed, replaced by shared <AdminBackButton /> at call sites.)

/**
 * A titled card.
 *
 * `hue` tints only the icon chip, never the card. Six cards all carrying a
 * coloured background reads as six warnings; the point of the colour is to let
 * her find the section she wants while scrolling, not to say anything about
 * its state. State still speaks through badges, which are the only things on
 * this screen allowed to be loud.
 */
/**
 * One fact on the dark strip.
 *
 * Deliberately not a Chakra Badge: these sit on #2c2925 and every Badge
 * colorScheme in the theme is tuned for a light ground, where the subtle
 * variants come out around 2:1 against this.
 */
/**
 * One labelled figure on the dark strip.
 *
 * Deliberately NOT a StripChip. The chips are states, each one a thing that
 * is either true or needs doing, and they earn their pill. These are the
 * arithmetic behind one of those chips, so they read as a line of numbers
 * under it rather than four more things to act on.
 */

function HeaderChip({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: 'good' | 'warn' | 'info';
}) {
  const palette =
    tone === 'good'
      ? { bg: 'green.50', color: 'green.700', border: 'green.100' }
      : tone === 'warn'
        ? { bg: 'orange.50', color: 'orange.700', border: 'orange.100' }
        : tone === 'info'
          ? { bg: 'blue.50', color: 'blue.700', border: 'blue.100' }
          : { bg: 'gray.50', color: 'gray.600', border: 'gray.200' };
  return (
    <Box
      as="span"
      fontSize="xs"
      lineHeight="24px"
      px={2.5}
      borderRadius="full"
      border="1px solid"
      borderColor={palette.border}
      whiteSpace="nowrap"
      fontWeight="500"
      bg={palette.bg}
      color={palette.color}
    >
      {children}
    </Box>
  );
}


function Section({
  title,
  icon,
  hue = 'gray',
  children,
}: {
  title: string;
  icon?: React.ElementType;
  hue?: string;
  children: React.ReactNode;
}) {
  return (
    <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="md" px={{ base: 5, md: 7 }} py={{ base: 5, md: 6 }} mb={5}>
      <HStack spacing={2.5} mb={4}>
        {icon && (
          <Flex
            align="center"
            justify="center"
            boxSize="26px"
            borderRadius="md"
            // One palette for every section (2026-10-26): the brand's gold on
            // cream. Each section used to wear its own colour (green, orange,
            // purple, blue, teal), and the page read as five systems.
            bg="brand.surface"
            border="1px solid"
            borderColor="brand.accentBorder"
            flexShrink={0}
            data-hue={hue}
          >
            <Icon as={icon} boxSize={3} color="brand.accentText" />
          </Flex>
        )}
        <Text fontSize="xs" fontWeight="500" letterSpacing="0.2em" textTransform="uppercase" color="gray.500">
          {title}
        </Text>
      </HStack>
      {children}
    </Box>
  );
}

/**
 * One of the four round actions under the client's name.
 *
 * Renders disabled rather than hidden when there is nothing behind it. A row
 * that changes arity depending on the booking makes her aim at a different
 * place every time, and "No number on file" is information: it tells her to
 * go and add one. Hiding the button just says nothing.
 */
/**
 * One Directions control, four rows.
 *
 * The address used to be built four times from two different sources: a tile,
 * a blue plate that was secretly the same link, three buttons under it, and
 * three MORE in the contract section reading a DIFFERENT value. Eight
 * tappable links for one fact, and the last set could drive her to a venue
 * that had since been corrected.
 *
 * Same sheet at both widths, by the owner's decision. One behaviour is one
 * thing to learn, Copy needs a home on a laptop anyway, and neither Waze nor
 * Apple Maps is a sane silent default there: Waze on desktop is the Live Map
 * and Apple Maps on desktop is a browser beta.
 *
 * A map link HANDS OFF to an app on a phone and never navigates, so opening
 * it in a new tab leaves an orphan blank one behind on iOS. This file already
 * reasons that out for tel: and mailto: in SummaryAction; the same rule is
 * applied here, using the touch test the image viewer already uses.
 */
/**
 * Open one of this booking's places in a navigator.
 *
 * A booking happens in more than one place often enough that this takes the
 * LIST, not an address: a ceremony and a reception, a proposal and the sunset
 * portraits after it. With one place it is exactly what it always was. With
 * several it asks which one first, because the alternative is Vero standing
 * outside a church being given directions to the reception venue.
 *
 * The place she is most likely to want is NOT the first one; it is the next
 * one she has not been to yet, and nothing here knows that. So it asks rather
 * than guessing, and it shows each place's label and time so the question is
 * answerable at a glance.
 */
/**
 * Where this booking happens, as an ordered list.
 *
 * ONE field replaces the single Session Location box. A booking with one
 * place looks and behaves exactly as it did: one address, one row, no extra
 * chrome. "Add another place" is what turns it into a ceremony and a
 * reception, or a proposal and the sunset portraits after it.
 *
 * Saves as a whole list rather than per row, because the order matters and a
 * half-saved list is worse than an unsaved one. The Save button appears only
 * once something has changed, matching InlineField beside it.
 *
 * The times are free text on purpose, in the same register as the contract's
 * own Time field, which is already prose for half of real bookings
 * ("Half-day coverage, approximately 4 hours"). A time picker here would
 * refuse a schedule that is genuinely not fixed yet.
 */
function SessionLocationsField({
  value,
  saving,
  onSave,
}: {
  value: SessionLocation[];
  saving?: boolean;
  onSave: (v: SessionLocation[]) => Promise<boolean | void>;
}) {
  const { t } = useAdminLang();
  const [draft, setDraft] = useState<SessionLocation[]>(() =>
    value.length ? value : [{ ...EMPTY_LOCATION }],
  );
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setDraft(value.length ? value : [{ ...EMPTY_LOCATION }]);
    setTouched(false);
  }, [value]);

  const dirty = touched && JSON.stringify(parseLocations(draft)) !== JSON.stringify(value);
  useDirtyFlag(dirty, t.clientDetail.sessionLocationsLabel);

  const set = (i: number, key: keyof SessionLocation, v: string) => {
    setDraft((d) => d.map((row, j) => (j === i ? { ...row, [key]: v } : row)));
    setTouched(true);
  };
  const add = () => { setDraft((d) => [...d, { ...EMPTY_LOCATION }]); setTouched(true); };
  const remove = (i: number) => {
    setDraft((d) => (d.length <= 1 ? [{ ...EMPTY_LOCATION }] : d.filter((_, j) => j !== i)));
    setTouched(true);
  };
  const move = (i: number, by: number) => {
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.length) return d;
      const next = [...d];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setTouched(true);
  };

  const many = draft.length > 1;

  return (
    <Box>
      <Text fontSize={{ base: 'xs', md: '2xs' }} fontWeight="500" color="brand.accent"
            letterSpacing={{ base: '0.15em', md: '0.2em' }} textTransform="uppercase" mb={2}>
        {many ? t.clientDetail.sessionLocationsLabel : t.clientDetail.sessionLocationLabel}
      </Text>

      <VStack align="stretch" spacing={3}>
        {draft.map((row, i) => (
          <Box key={i} borderWidth={many ? '1px' : '0'} borderColor="gray.200"
               borderRadius={many ? 'md' : undefined} p={many ? 3 : 0}>
            {many && (
              <Flex align="center" gap={2} mb={2}>
                <Text fontSize="2xs" fontWeight="500" letterSpacing="0.18em"
                      textTransform="uppercase" color="gray.400" flex="1">
                  {t.clientDetail.placeN(i + 1)}
                </Text>
                <IconButton aria-label={t.clientDetail.moveUp} icon={<Icon as={FaChevronUp} boxSize={3} />}
                  size="sm" variant="ghost" minW="36px" minH="36px" isDisabled={i === 0}
                  onClick={() => move(i, -1)} />
                <IconButton aria-label={t.clientDetail.moveDown} icon={<Icon as={FaChevronDown} boxSize={3} />}
                  size="sm" variant="ghost" minW="36px" minH="36px" isDisabled={i === draft.length - 1}
                  onClick={() => move(i, 1)} />
                <IconButton aria-label={t.clientDetail.removePlace} icon={<Icon as={FaTimes} boxSize={3} />}
                  size="sm" variant="ghost" color="red.500" minW="36px" minH="36px"
                  onClick={() => remove(i)} />
              </Flex>
            )}

            <VStack align="stretch" spacing={2}>
              {many && (
                <Input value={row.label} h="44px" bg="white" fontSize="sm"
                  placeholder={t.clientDetail.placeLabelPlaceholder}
                  onChange={(e) => set(i, 'label', e.target.value)} />
              )}
              <Input value={row.address} h="44px" bg="white" fontSize="sm"
                placeholder={t.clientDetail.placeAddressPlaceholder}
                onChange={(e) => set(i, 'address', e.target.value)} />
              <Flex gap={2}>
                <Input value={row.starts_at} h="44px" bg="white" fontSize="sm" flex="1"
                  placeholder={t.clientDetail.placeStartPlaceholder}
                  onChange={(e) => set(i, 'starts_at', e.target.value)} />
                <Input value={row.ends_at} h="44px" bg="white" fontSize="sm" flex="1"
                  placeholder={t.clientDetail.placeEndPlaceholder}
                  onChange={(e) => set(i, 'ends_at', e.target.value)} />
              </Flex>
              {row.address.trim() && (
                <CTAButton href={directionsUrl(row.address)} newTab variant="ghost" size="sm"
                  icon={FaMapMarkerAlt}>
                  {t.clientDetail.openInMaps}
                </CTAButton>
              )}
            </VStack>
          </Box>
        ))}
      </VStack>

      <Flex gap={2} mt={3} wrap="wrap">
        {draft.length < MAX_LOCATIONS && (
          <CTAButton variant="ghost" size="sm" onClick={add}>
            {t.clientDetail.addPlace}
          </CTAButton>
        )}
        {dirty && (
          <CTAButton variant="solid" size="sm" isLoading={saving}
            onClick={async () => { const ok = await onSave(parseLocations(draft)); if (ok !== false) setTouched(false); }}>
            {t.common.save}
          </CTAButton>
        )}
      </Flex>

      <Text fontSize="xs" color="gray.500" mt={2} fontWeight="300">
        {t.clientDetail.sessionLocationHelp}
      </Text>
    </Box>
  );
}

function DirectionsSheet({
  locations,
  lang,
  isOpen,
  onClose,
}: {
  locations: SessionLocation[];
  lang: AdminLang;
  isOpen: boolean;
  onClose: () => void;
}) {
  const tv = travelCopy(lang);
  // `lang` is passed in for travelCopy; the panel dictionary still comes from
  // the context, so the footer Close reads the same string as every other one.
  const { t } = useAdminLang();
  const [copied, setCopied] = useState(false);
  const withAddress = locations.filter((l) => l.address);
  const [pickedIdx, setPickedIdx] = useState(0);
  // Reopening must not leave last time's choice selected: she opens this
  // twice on a wedding day and the second time is for the other venue.
  useEffect(() => { if (isOpen) setPickedIdx(0); }, [isOpen]);
  const picked = withAddress[Math.min(pickedIdx, Math.max(0, withAddress.length - 1))];
  const address = picked?.address ?? '';
  const choosing = withAddress.length > 1;
  const isTouch =
    typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard blocked. The address is selectable on the plate above. */
    }
  };

  const apps = [
    { label: tv.waze, href: wazeLink(address) },
    { label: tv.googleMaps, href: googleDirectionsLink(address) },
    { label: tv.appleMaps, href: appleMapsLink(address) },
  ];

  return (
    <MobileSheetModal
      isOpen={isOpen}
      onClose={onClose}
      title={tv.openIn}
      /**
       * A bottom sheet, and no corner X.
       *
       * This opens while Vero is standing outside a venue holding a camera.
       * Full screen put the map buttons near the TOP of the phone and the only
       * way out was a 40px close button pinned to the top right: under the
       * 44px floor, and in the one corner a right thumb cannot reach without
       * putting something down. The rows now sit in the bottom half and the
       * way out is a full width control in the footer, which already clears
       * the home indicator.
       */
      sheet
      hideCloseButton
      footer={
        <MobileSheetFooter>
          <CTAButton variant="ghost" size="md" fullWidth onClick={onClose}>
            {t.common.close}
          </CTAButton>
        </MobileSheetFooter>
      }
    >
      <VStack align="stretch" spacing={2} pb={2}>
        {choosing && (
          <VStack align="stretch" spacing={1.5} mb={1}>
            {withAddress.map((l, i) => {
              const on = i === pickedIdx;
              return (
                <Box
                  key={i}
                  as="button"
                  type="button"
                  onClick={() => setPickedIdx(i)}
                  textAlign="left"
                  w="100%"
                  minH="52px"
                  px={3}
                  py={2}
                  borderWidth="1px"
                  borderColor={on ? 'brand.accent' : 'gray.200'}
                  bg={on ? 'orange.50' : 'white'}
                  borderRadius="md"
                  sx={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <Text fontSize="sm" color="gray.800" fontWeight={on ? '500' : '400'} noOfLines={1}>
                    {l.label || l.address}
                  </Text>
                  <Text fontSize="xs" color="gray.500" noOfLines={1}>
                    {[l.starts_at && l.ends_at ? `${l.starts_at} to ${l.ends_at}` : l.starts_at || l.ends_at, l.label ? l.address : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </Box>
              );
            })}
          </VStack>
        )}
        <Text fontSize="sm" color="gray.600" fontWeight="300" mb={1}>
          {address}
        </Text>
        {apps.map((app) => (
          <CTAButton
            key={app.label}
            href={app.href}
            newTab={!isTouch}
            variant="outline"
            size="md"
            icon={FaExternalLinkAlt}
            fullWidth
            onClick={onClose}
          >
            {app.label}
          </CTAButton>
        ))}
        <CTAButton
          onClick={copy}
          variant="ghost"
          size="md"
          icon={FaCopy}
          fullWidth
        >
          {copied ? tv.addressCopied : tv.copyAddress}
        </CTAButton>
      </VStack>
    </MobileSheetModal>
  );
}

/**
 * Hand the gallery out again: the link, the password, or the whole message.
 *
 * Three separate targets because she wants different things at different
 * moments. Pasting the link into an existing thread is the common case; the
 * bare password is for reading down a phone; the full message is for a client
 * she has not written to yet.
 *
 * The clipboard can reject on an insecure origin and can be absent entirely,
 * so every call is guarded and every value is also visible as selectable text.
 * A copy button that silently does nothing is worse than no copy button.
 */
function ShareGallery({
  galleryPassword,
  firstName,
  expiresIso,
}: {
  galleryPassword: string;
  firstName: string;
  expiresIso: string | null;
}) {
  const { t } = useAdminLang();
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const url = galleryDirectUrl(galleryPassword);
  const message = buildShareMessage(firstName, expiresIso, galleryPassword);

  const copy = async (what: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      setFailed(false);
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
    } catch {
      // Say so rather than appearing to have worked. The text below is
      // selectable, which is the fallback.
      setFailed(true);
    }
  };

  const targets = [
    { key: 'link', label: t.clientDetail.shareCopyLink, value: url },
    { key: 'password', label: t.clientDetail.shareCopyPassword, value: galleryPassword },
    { key: 'message', label: t.clientDetail.shareCopyMessage, value: message },
  ];

  return (
    <Box>
      <Text fontSize={{ base: 'xs', md: '2xs' }} fontWeight="500" color="brand.accent" letterSpacing={{ base: '0.15em', md: '0.2em' }} textTransform="uppercase" mb={2}>
        {t.clientDetail.shareHeading}
      </Text>
      <Stack direction={{ base: 'column', md: 'row' }} spacing={2}>
        {targets.map((target) => (
          <CTAButton
            key={target.key}
            onClick={() => copy(target.key, target.value)}
            variant="outline"
            size="sm"
            icon={copied === target.key ? FaCheck : FaCopy}
            fullWidth={{ base: true, md: false }}
          >
            {copied === target.key ? t.clientDetail.shareCopied : target.label}
          </CTAButton>
        ))}
      </Stack>
      {failed && (
        <Text fontSize="xs" color="red.500" mt={1.5}>
          {t.clientDetail.shareCopyFailed}
        </Text>
      )}
      {/* Selectable, so the link is recoverable by hand when the clipboard is
          unavailable, and so she can see exactly what she is about to send. */}
      <Text fontSize="xs" color="gray.500" mt={1.5} wordBreak="break-all" userSelect="all">
        {url}
      </Text>
    </Box>
  );
}

/**
 * Push a delivered gallery's expiry further out.
 *
 * Offers whole months rather than a date picker on purpose: the question she
 * is answering is "give them a bit longer", not "pick the exact day". Three
 * taps total, and a date field on a phone is the slowest control there is.
 *
 * Extends from the CURRENT expiry, not from today, so pressing "+1 month"
 * twice gives two months rather than quietly collapsing to one. That also
 * matches what the words say.
 */
function ExtendGallery({
  expiresAt,
  saving,
  onExtend,
  onClose,
}: {
  expiresAt: string;
  saving: boolean;
  onExtend: (iso: string) => Promise<boolean>;
  /** Opened and closed by the Extend gallery button in the actions row. */
  onClose: () => void;
}) {
  const { t } = useAdminLang();

  // Same clamping rule as the server: 31 January plus a month is 28 February,
  // not 3 March. Two implementations of one rule is a smell, but this one is
  // only ever a preview of the date the server will compute, and the server is
  // the one that decides.
  const plusMonths = (from: Date, months: number): Date => {
    const d = new Date(from.getTime());
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d;
  };

  // From the later of now and the current expiry. An already-expired gallery
  // extended by "+1 month" should be live for a month, not for whatever is
  // left of a month that already ended.
  const base = new Date(Math.max(Date.now(), new Date(expiresAt).getTime()));
  return (
    <Box mt={2} p={3} bg="gray.50" border="1px solid" borderColor="gray.200" borderRadius="sm">
      <Text fontSize="xs" color="gray.600" mb={2}>
        {t.clientDetail.extendGalleryHelp(formatDate(expiresAt))}
      </Text>
      <Stack direction={{ base: 'column', md: 'row' }} spacing={2}>
        {[1, 3, 6].map((m) => (
          <CTAButton
            key={m}
            onClick={async () => {
              const ok = await onExtend(plusMonths(base, m).toISOString());
              if (ok) onClose();
            }}
            variant="outline"
            size="sm"
            isDisabled={saving}
            fullWidth={{ base: true, md: false }}
          >
            {t.clientDetail.extendByMonths(m)}
          </CTAButton>
        ))}
      </Stack>
      <Box
        as="button"
        type="button"
        onClick={onClose}
        mt={2}
        fontSize="xs"
        color="gray.500"
        bg="transparent"
        border="none"
        px={0}
        minH="44px"
        cursor="pointer"
      >
        {t.common.cancel}
      </Box>
    </Box>
  );
}


function Stat({
  label,
  value,
  emphasize,
  note,
  noteTone,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
  /** A short line under the figure: what it includes, or whether it was paid. */
  note?: string;
  noteTone?: 'good' | 'warn' | 'muted';
}) {
  return (
    <VStack align="flex-start" spacing={0.5}>
      <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.400" textTransform="uppercase" letterSpacing={{ base: '0.15em', md: '0.15em' }}>
        {label}
      </Text>
      <Text fontSize={{ base: 'xl', md: '2xl' }} fontWeight={emphasize ? '500' : '300'} color={emphasize ? 'gray.800' : 'gray.700'} lineHeight="1.2">
        {value}
      </Text>
      {note && (
        <Text
          fontSize="xs"
          fontWeight={noteTone === 'good' || noteTone === 'warn' ? '500' : '400'}
          color={noteTone === 'good' ? 'green.700' : noteTone === 'warn' ? 'orange.700' : 'gray.500'}
        >
          {note}
        </Text>
      )}
    </VStack>
  );
}

/**
 * Live delivery state of the invite email, looked up on demand.
 *
 * Not polled: by the time anyone is on this screen the send is minutes or
 * days old and the answer is settled, so one lookup when the section renders
 * is enough. `/api/email-status` needs no auth because a Resend id is already
 * unguessable, which is why this can be a plain fetch.
 */
function InviteDelivery({ emailId, sentAt }: { emailId: string; sentAt: string | null }) {
  const { t, lang } = useAdminLang();
  const [state, setState] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/email-status?id=${encodeURIComponent(emailId)}`);
        const data = await res.json();
        if (!cancelled) setState(data?.status ?? 'unknown');
      } catch {
        if (!cancelled) setState('unknown');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [emailId]);

  if (!state) return null;
  const bad = ['bounced', 'complained', 'failed', 'canceled', 'suppressed'].includes(state);
  const good = ['delivered', 'delivery_delayed', 'opened', 'clicked'].includes(state);
  return (
    <Text fontSize="2xs" color={bad ? 'red.600' : good ? 'green.600' : 'gray.500'} mt={1}>
      {t.clientDetail.inviteEmailState(state)}
      {sentAt ? ` · ${fmtAdminDateTime(sentAt, lang)}` : ''}
    </Text>
  );
}

/**
 * Is this a plausible email address? The server is the real judge; this only
 * stops an obvious typo before it is saved onto the booking and mailed.
 */
const looksLikeEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/**
 * Before delivery: the Drive link and the send, as ONE step.
 *
 * It used to be a text box with a bare Save, and then, somewhere to the right,
 * a separate Mark as Delivered that actually released the photos and emailed
 * the client. Vero pasted the link, pressed Save, and was left wondering
 * whether anything had happened (2026-10-09). Now the main button says what
 * it does: Save and send when there is an address to send to, Save and
 * deliver when there is not.
 *
 * No address on file is the moment to ask for one, so a box appears for it,
 * optional: an empty one never blocks delivery, it only means nothing is
 * emailed and she sends the link herself with Copy message afterwards. Full
 * accounts always have an address (it is their login), so the box only ever
 * shows on gallery-only bookings.
 *
 * Save without sending stays, for previewing the gallery before releasing it.
 */
function SendGallery({
  driveUrl,
  clientEmail,
  busy,
  onSend,
  onSaveOnly,
}: {
  driveUrl: string;
  clientEmail: string;
  busy: boolean;
  onSend: (url: string, email: string) => Promise<void>;
  onSaveOnly: (url: string) => Promise<boolean>;
}) {
  const { t } = useAdminLang();
  const [url, setUrl] = useState(driveUrl);
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => { setUrl(driveUrl); }, [driveUrl]);

  const trimmedUrl = url.trim();
  const urlChanged = trimmedUrl !== driveUrl;
  const sendTo = clientEmail || email.trim();
  const emailing = Boolean(sendTo);
  // The URL is what the gallery IS, so a dirty box warns before leaving.
  // A typed email counts only while its box is showing: once Save and send
  // has stored it, the box hides but still holds the text.
  useDirtyFlag(urlChanged || (!clientEmail && Boolean(email.trim())), t.clientDetail.driveUrlLabel);

  const primaryLabel = urlChanged || !driveUrl
    ? emailing ? t.clientDetail.gallerySaveAndSend : t.clientDetail.gallerySaveAndDeliver
    : emailing ? t.clientDetail.gallerySend : t.clientDetail.galleryDeliver;

  const send = async () => {
    setProblem(null);
    if (!clientEmail && email.trim() && !looksLikeEmail(email)) {
      setProblem(t.clientDetail.galleryEmailInvalid);
      return;
    }
    await onSend(trimmedUrl, clientEmail ? '' : email.trim());
  };

  const fieldLabel = (text: string) => (
    <Text fontSize={{ base: 'xs', md: '2xs' }} fontWeight="500" color="brand.accent" letterSpacing={{ base: '0.15em', md: '0.2em' }} textTransform="uppercase" mb={2}>
      {text}
    </Text>
  );

  return (
    <Box data-testid="send-gallery">
      {fieldLabel(t.clientDetail.driveUrlLabel)}
      <Input
        value={url}
        onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
        placeholder={t.clientDetail.driveUrlPlaceholder}
        h="44px"
        bg="white"
        border="1px solid"
        borderColor={urlChanged ? 'brand.accent' : 'gray.300'}
        borderRadius="sm"
        fontSize={{ base: 'md', md: 'sm' }}
        _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
      />
      <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
        {t.clientDetail.driveUrlHelp}
      </Text>

      {!clientEmail && (
        <Box mt={4}>
          {fieldLabel(t.clientDetail.galleryEmailOptionalLabel)}
          <Input
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setProblem(null); }}
            placeholder="client@example.com"
            h="44px"
            bg="white"
            border="1px solid"
            borderColor={problem ? 'red.400' : 'gray.300'}
            borderRadius="sm"
            fontSize={{ base: 'md', md: 'sm' }}
            _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
          />
          <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
            {t.clientDetail.galleryEmailOptionalHelp}
          </Text>
        </Box>
      )}

      <Stack direction={{ base: 'column', md: 'row' }} spacing={2} mt={4} align={{ base: 'stretch', md: 'center' }}>
        <CTAButton
          onClick={send}
          variant="solid"
          size="sm"
          icon={emailing ? FaPaperPlane : FaCheck}
          isLoading={busy}
          loadingText={t.clientDetail.delivering}
          isDisabled={!trimmedUrl}
          fullWidth={{ base: true, md: false }}
        >
          {primaryLabel}
        </CTAButton>
        {urlChanged && trimmedUrl && (
          <CTAButton
            onClick={() => { void onSaveOnly(trimmedUrl); }}
            variant="outline"
            size="sm"
            isDisabled={busy}
            fullWidth={{ base: true, md: false }}
          >
            {t.clientDetail.gallerySaveOnly}
          </CTAButton>
        )}
      </Stack>
      {trimmedUrl && (
        <Text fontSize="xs" color="gray.500" mt={2} fontWeight="300">
          {emailing ? t.clientDetail.gallerySendHelp(sendTo) : t.clientDetail.galleryDeliverHelp}
        </Text>
      )}
      {problem && (
        <Text fontSize="xs" color="red.600" mt={2}>
          {problem}
        </Text>
      )}
    </Box>
  );
}

/**
 * Did the photos-are-ready email arrive? The same spinner, green check or red
 * warning the Messages thread shows (DeliveryBadge), so "sent" and
 * "delivered" read the same everywhere. It used to ask Resend once, on load,
 * and print the raw word; right after a send that word was "sent" and stayed
 * "sent" until the page was reloaded. Now it keeps asking, every few seconds,
 * until Resend has a final answer or two minutes have passed.
 */
const EMAIL_STATUS_POLL_MS = 4000;
const EMAIL_STATUS_MAX_MS = 120_000;

function GalleryEmailStatus({ emailId, sentAt, email }: { emailId: string; sentAt: string | null; email: string }) {
  const { t, lang } = useAdminLang();
  const [state, setState] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    // Send email again brings a new id: the last email's Bounced or
    // Delivered must not sit beside the new send time.
    setState(null);
    const ask = async () => {
      let next: string | null = null;
      try {
        const res = await fetch(`/api/email-status?id=${encodeURIComponent(emailId)}`);
        const data = await res.json();
        next = typeof data?.status === 'string' ? data.status : null;
      } catch {
        next = null;
      }
      if (cancelled) return;
      // Nothing known yet reads as sent: Resend accepted it, which is true.
      setState(next ?? 'sent');
      const settled = next !== null && DELIVERY_TERMINAL.includes(deliveryStateOf(next) ?? '');
      if (!settled && Date.now() - started < EMAIL_STATUS_MAX_MS) timer = setTimeout(ask, EMAIL_STATUS_POLL_MS);
    };
    void ask();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [emailId]);

  if (!state) return null;
  return (
    <Box data-testid="gallery-email-status">
      <DeliveryBadge
        state={state}
        align="start"
        detail={t.clientDetail.galleryEmailTo(email, sentAt ? fmtAdminDateTime(sentAt, lang) : '')}
      />
    </Box>
  );
}

/**
 * After delivery: what can be done with a delivered gallery, as four buttons
 * like the rest of the panel. They were three small underlined links, easy
 * to miss and easy to mis-tap on a phone.
 *
 * Copy message is new (2026-10-09): the exact words the email sends, ending
 * "reply to this message", for WhatsApp, Instagram or a partner, from the
 * same module as the email so the two cannot drift (src/data/delivery-message.ts).
 *
 * With no address on file, the email button offers to take one there and
 * then, the same offer the send step makes.
 */
function DeliveredGalleryActions({
  clientEmail,
  message,
  resending,
  extendOpen,
  onEmail,
  onToggleExtend,
  onUndo,
}: {
  clientEmail: string;
  message: string;
  resending: boolean;
  extendOpen: boolean;
  onEmail: (newEmail: string | null) => Promise<void>;
  onToggleExtend: () => void;
  onUndo: () => void;
}) {
  const { t } = useAdminLang();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [askEmail, setAskEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(message);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <Box data-testid="gallery-actions">
      <Stack direction={{ base: 'column', md: 'row' }} spacing={2} wrap="wrap">
        <CTAButton
          onClick={() => (clientEmail ? void onEmail(null) : setAskEmail((v) => !v))}
          variant="outline"
          size="sm"
          icon={FaEnvelope}
          isLoading={resending}
          loadingText={t.common.sending}
          fullWidth={{ base: true, md: false }}
        >
          {clientEmail ? t.clientDetail.galleryEmailAgain : t.clientDetail.galleryEmailIt}
        </CTAButton>
        <CTAButton
          onClick={copy}
          variant="outline"
          size="sm"
          icon={copied ? FaCheck : FaCopy}
          fullWidth={{ base: true, md: false }}
        >
          {copied ? t.clientDetail.shareCopied : t.clientDetail.galleryCopyMessage}
        </CTAButton>
        <CTAButton
          onClick={onToggleExtend}
          variant={extendOpen ? 'solid' : 'outline'}
          size="sm"
          icon={FaClock}
          fullWidth={{ base: true, md: false }}
        >
          {t.clientDetail.galleryExtend}
        </CTAButton>
        <CTAButton onClick={onUndo} variant="outline" size="sm" icon={FaUndo} fullWidth={{ base: true, md: false }}>
          {t.clientDetail.galleryUndo}
        </CTAButton>
      </Stack>
      <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
        {t.clientDetail.galleryCopyHelp}
      </Text>
      {copyFailed && (
        <Text fontSize="xs" color="red.500" mt={1.5}>
          {t.clientDetail.shareCopyFailed}
        </Text>
      )}
      {!clientEmail && askEmail && (
        <Stack direction={{ base: 'column', md: 'row' }} spacing={2} mt={3} align={{ base: 'stretch', md: 'center' }}>
          <Input
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setProblem(null); }}
            placeholder="client@example.com"
            h="44px"
            bg="white"
            border="1px solid"
            borderColor={problem ? 'red.400' : 'gray.300'}
            borderRadius="sm"
            fontSize={{ base: 'md', md: 'sm' }}
            maxW={{ md: '320px' }}
            _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
          />
          <CTAButton
            onClick={async () => {
              if (!looksLikeEmail(email)) { setProblem(t.clientDetail.galleryEmailInvalid); return; }
              await onEmail(email.trim());
            }}
            variant="solid"
            size="sm"
            icon={FaPaperPlane}
            isLoading={resending}
            loadingText={t.common.sending}
            fullWidth={{ base: true, md: false }}
          >
            {t.clientDetail.galleryEmailSend}
          </CTAButton>
        </Stack>
      )}
      {problem && (
        <Text fontSize="xs" color="red.600" mt={2}>
          {problem}
        </Text>
      )}
    </Box>
  );
}

function ContractBadge({ status, signedAt }: { status: string; signedAt: string | null }) {
  const { t } = useAdminLang();
  if (status === 'signed' && signedAt) {
    return (
      <HStack>
        <Badge colorScheme="green" variant="subtle">{t.clientDetail.contractSigned}</Badge>
        <Text fontSize="sm" color="gray.600">{t.clientDetail.contractSignedOn(formatDate(signedAt))}</Text>
      </HStack>
    );
  }
  if (status === 'pending') return <Badge colorScheme="orange" variant="subtle">{t.clientDetail.contractPending}</Badge>;
  if (status === 'void') return <Badge colorScheme="red" variant="subtle">{t.clientDetail.contractVoid}</Badge>;
  return <Badge colorScheme="gray" variant="subtle">{t.clientDetail.contractNA}</Badge>;
}

// Inline editable field, keeps its own draft state so saves only happen
// on blur/save, not every keystroke.
function InlineField({
  label,
  value,
  helpText,
  type = 'text',
  placeholder,
  normalize,
  validate,
  dangerConfirm,
  readOnly,
  saving,
  onSave,
}: {
  label: string;
  value: string;
  helpText?: string;
  type?: 'text' | 'date';
  placeholder?: string;
  // Applied to what she types, before it reaches the draft. Only the session
  // label uses it, so that a label typed here comes out in the same shape as
  // one typed on either create screen. Normalising on save instead would leave
  // the box showing text the database does not hold.
  normalize?: (v: string) => string;
  // Returns a message when the draft cannot be saved, or null when it can.
  // Checked BEFORE the post, because the alternative this replaces was the
  // server quietly declining to act and returning success anyway.
  validate?: (v: string) => string | null;
  // When present, Save arms a two-step confirmation that NAMES THE
  // CONSEQUENCE before the post. For fields whose blast radius reaches things
  // already sent to a client and cannot be pulled back.
  dangerConfirm?: { title: string; body: string; confirmLabel: string };
  // Renders the value and the reason instead of an editable box. For fields
  // the SERVER will refuse: offering an input and a Save button for something
  // that cannot be saved is a promise the screen cannot keep, and the refusal
  // arrived in a page-level box three screenfuls above the button she pressed.
  readOnly?: { reason: string };
  saving?: boolean;
  onSave: (v: string) => Promise<boolean | void>;
}) {
  const { t } = useAdminLang();
  const [draft, setDraft] = useState(value);
  const [touched, setTouched] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  // Resync local draft when the canonical value changes (e.g. after a reload).
  useEffect(() => {
    setDraft(value);
    setTouched(false);
    setInvalid(null);
    setArmed(false);
  }, [value]);

  // Compare like against like. `draft` is re-normalized on every keystroke, so
  // comparing it to the RAW stored value makes a legacy label permanently
  // dirty: a stored `Newborn Shoot` against a draft the box re-slugs to
  // `newborn-shoot` can never be typed back into agreement, which would leave
  // the Back warning and the beforeunload veto armed forever with nothing
  // actually unsaved. Normalize the seed for the COMPARISON only, never for
  // what the box displays on arrival.
  const dirty = touched && draft !== (normalize ? normalize(value) : value);
  // The same test the Save button uses, so the leave warning and the visible
  // Save button can never disagree about whether this box is holding anything.
  // A read-only field can never be dirty, so it must never report as such:
  // otherwise a screen she cannot edit warns her about losing work.
  useDirtyFlag(!readOnly && dirty, label);

  if (readOnly) {
    return (
      <Box>
        <Text fontSize={{ base: 'xs', md: '2xs' }} fontWeight="500" color="gray.400" letterSpacing={{ base: '0.15em', md: '0.2em' }} textTransform="uppercase" mb={2}>
          {label}
        </Text>
        <Text fontSize="sm" color={value ? 'gray.700' : 'gray.400'} minH="24px">
          {value || t.clientDetail.summaryNotSet}
        </Text>
        <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
          {readOnly.reason}
        </Text>
      </Box>
    );
  }

  return (
    <Box>
      <Text fontSize={{ base: 'xs', md: '2xs' }} fontWeight="500" color="brand.accent" letterSpacing={{ base: '0.15em', md: '0.2em' }} textTransform="uppercase" mb={2}>
        {label}
      </Text>
      <Flex gap={2} align="stretch">
        <Input
          type={type}
          value={draft}
          onChange={(e) => {
            setDraft(normalize ? normalize(e.target.value) : e.target.value);
            setTouched(true);
            // Clear on edit rather than re-validating per keystroke: telling
            // her the value is wrong while she is halfway through typing it is
            // how a field learns to be ignored.
            setInvalid(null);
            // Editing after arming disarms it. The confirmation describes the
            // value she was looking at when she pressed Save, and a changed
            // draft is a different consequence.
            setArmed(false);
          }}
          placeholder={placeholder}
          h="44px"
          bg="white"
          border="1px solid"
          aria-invalid={invalid ? true : undefined}
          borderColor={invalid ? 'red.400' : dirty ? 'brand.accent' : 'gray.300'}
          color="gray.800"
          // iOS Safari zooms on focus for any input <16px. Bump to md
          // (16px) on mobile, keep sm (14px) desktop-side.
          fontSize={{ base: 'md', sm: 'sm' }}
          borderRadius="sm"
          _hover={{ borderColor: dirty ? 'brand.accent' : 'gray.400' }}
          _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
        />
        {dirty && (
          <CTAButton
            onClick={async () => {
              const problem = validate ? validate(draft) : null;
              if (problem) {
                setInvalid(problem);
                return;
              }
              setInvalid(null);
              if (dangerConfirm && !armed) {
                setArmed(true);
                return;
              }
              const ok = await onSave(draft);
              if (ok !== false) {
                setTouched(false);
                setArmed(false);
              }
            }}
            variant="solid"
            size="sm"
            isLoading={saving}
            loadingText={t.clientDetail.saving}
          >
            {t.common.save}
          </CTAButton>
        )}
      </Flex>

      {/* Inline, not a modal, matching every other confirmation on this
          screen. States what breaks, in the sentence, rather than asking
          "are you sure" about an unnamed consequence. */}
      {dangerConfirm && armed && (
        <Box mt={2} p={3} bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm">
          <Text fontSize="sm" fontWeight="500" color="orange.900" mb={1}>
            {dangerConfirm.title}
          </Text>
          <Text fontSize="xs" color="orange.800" mb={3}>
            {dangerConfirm.body}
          </Text>
          <Stack direction={{ base: 'column', md: 'row' }} spacing={2}>
            <CTAButton
              onClick={async () => {
                const ok = await onSave(draft);
                if (ok !== false) {
                  setTouched(false);
                  setArmed(false);
                }
              }}
              variant="solid"
              size="sm"
              isLoading={saving}
              loadingText={t.clientDetail.saving}
              fullWidth={{ base: true, md: false }}
            >
              {dangerConfirm.confirmLabel}
            </CTAButton>
            <CTAButton
              onClick={() => setArmed(false)}
              variant="ghost"
              size="sm"
              fullWidth={{ base: true, md: false }}
            >
              {t.common.cancel}
            </CTAButton>
          </Stack>
        </Box>
      )}
      {/* Beneath the field, not in the page-level error box, which on this
          2700 line screen sits three screenfuls above the box she pressed. */}
      {invalid && (
        <Text fontSize="xs" color="red.500" mt={1.5}>
          {invalid}
        </Text>
      )}
      {helpText && !invalid && (
        <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
          {helpText}
        </Text>
      )}
    </Box>
  );
}

/**
 * Session type, picked from the contract types instead of typed by hand.
 *
 * Free text was survivable while there was one contract. With six, "famliy" on
 * one row and "family" on the next is the difference between a Clients list you
 * can read at a glance and a pile of strings, and nothing lined the label up
 * with the contract the client was being asked to sign.
 *
 * While a contract is pending this writes BOTH columns, the label and the
 * contract type, the same way the creation form sets them together. The server
 * re-renders the contract body into the new type, so the alternative Vero used
 * to have (void the portal, re-create it, re-send the invite) is gone. Once the
 * contract is signed the server refuses the change, so the field goes read-only
 * here rather than offering a choice that comes back as a 409.
 *
 * On a gallery-only row the contract type column holds an untouched default and
 * means nothing, and there is no pending contract to re-render, so that case
 * stays the free-text label box it always was. The gallery-only create screen
 * still writes anything SessionTypePicker offers into this column (newborn,
 * anniversary, boudoir, and a Custom box on top of those), and a screen that
 * can only spell six words could not correct one of them.
 *
 * The list is the contract-type registry, but a stored key we no longer
 * recognise is kept as an option, so opening this screen on an older row does
 * not quietly relabel it on the next save.
 *
 * Other / Custom gets a Session Label box of its own next to the select. The
 * select binds to the TEMPLATE key, so on an Other booking filed as 'newborn'
 * it reads "Other / Custom" and the word 'newborn' appeared nowhere: the first
 * save wrote the template key back over it and the only record of what the
 * shoot actually was went with it. The label box is that record, and it is the
 * same box the create form shows for the same reason.
 */
function SessionTypeField({
  portal,
  saving,
  onSave,
}: {
  portal: PortalDetail;
  saving?: boolean;
  onSave: (patch: {
    session_type: string;
    contract_template_key?: string;
  }) => Promise<boolean | void>;
}) {
  const { t } = useAdminLang();
  // While the contract is pending the contract type is the authoritative
  // answer, because that is what the client is actually being asked to sign.
  // Everywhere else the label is all there is.
  const editsContractType = portal.mode === 'full' && portal.contract_status === 'pending';
  const storedLabel = portal.session_type ?? '';
  const current = editsContractType ? portal.contract_template_key : storedLabel;
  // A label that is only the template key is not a label. Rows saved before the
  // label box existed hold 'other' in that column, and echoing it into the box
  // would make Vero delete the word "other" by hand before she could type the
  // real one. Same seeding rule the create form uses.
  const seedLabel = isContractTemplateKey(storedLabel) ? '' : storedLabel;
  const [draft, setDraft] = useState(current);
  // Kept across a change of type on purpose: picking Portrait, thinking better
  // of it and picking Other again must not lose the word she already typed.
  const [labelDraft, setLabelDraft] = useState(seedLabel);

  // Resync the local draft when a reload brings a fresh value in, same as
  // InlineField above.
  useEffect(() => {
    setDraft(current);
  }, [current]);
  useEffect(() => {
    setLabelDraft(seedLabel);
  }, [seedLabel]);

  // Only the type whose spec says so gets a second box. Everything else files
  // itself under the template key, exactly as the create form does, so there is
  // no second picker to keep in agreement with the contract.
  const wantsCustomLabel = Boolean(templateSpecFor(draft)?.allowsCustomLabel);
  // A blank label falls back to the template key rather than writing an empty
  // string, the same way the create form does: a row with no label loses its
  // badge on the Clients list and on the calendar entirely.
  const nextLabel = wantsCustomLabel ? cleanSessionLabel(labelDraft) || draft : draft;
  // Compare what WOULD be saved against what IS stored, each normalized the
  // same way. Comparing the raw strings looks like it protects a legacy label
  // such as "Newborn Shoot" from reading as dirty on arrival, but it does the
  // opposite the moment she types: the box slugs live, so one keystroke plus
  // Backspace leaves "newborn-shoot" against a stored "Newborn Shoot" and
  // retyping the stored words cannot clear it, because they slug again. That
  // was merely a stale Save button before; useDirtyFlag turns it into a leave
  // warning and a beforeunload veto that cannot be dismissed. Arrival is still
  // clean because both sides normalize to the same string.
  //
  // Computed up here, above the two early returns below, only because a hook
  // reads it: the other two branches render an InlineField, which reports its
  // own unsaved state, and neither of them can move this select's draft, so
  // editsContractType keeps this instance from claiming their work as well.
  const dirty =
    draft !== current ||
    (wantsCustomLabel && cleanSessionLabel(labelDraft) !== cleanSessionLabel(seedLabel));
  useDirtyFlag(editsContractType && dirty, t.clientDetail.sessionTypeLabel);

  const label = (
    <Text
      fontSize={{ base: 'xs', md: '2xs' }}
      fontWeight="500"
      color="brand.accent"
      letterSpacing={{ base: '0.15em', md: '0.2em' }}
      textTransform="uppercase"
      mb={2}
    >
      {t.clientDetail.sessionTypeLabel}
    </Text>
  );

  // Once the contract is signed the TYPE is frozen, because re-rendering the
  // body would rewrite a document the client has already read, and the server
  // refuses a changed contract_template_key on a signed row. The filing label
  // is not part of that document: it is the kicker above, the Clients list and
  // the calendar, and _portal-update.ts patches session_type unconditionally at
  // any status. Locking both meant a typo in a label on a signed booking could
  // only be fixed in the database, so only the type is read-only here.
  if (portal.contract_status === 'signed') {
    return (
      <Box>
        {label}
        <Text fontSize="sm" color="gray.600">
          {typeLabel(portal.contract_template_key) || t.clientDetail.typeNotSet}
        </Text>
        <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
          {t.clientDetail.contractTypeLocked}
        </Text>
        <Box mt={4}>
          <InlineField
            label={t.clientDetail.sessionLabelLabel}
            value={storedLabel}
            helpText={t.clientDetail.sessionLabelHelpSigned}
            normalize={sessionLabelSlug}
            saving={saving}
            onSave={(v) => onSave({ session_type: cleanSessionLabel(v) || portal.contract_template_key })}
          />
        </Box>
      </Box>
    );
  }

  // With no pending contract there is no contract type to drive, and this
  // column goes back to being the free text both create screens still write
  // into it: AdminNewGalleryOnly files gallery-only rows through
  // SessionTypePicker, whose standard chips include newborn, anniversary and
  // boudoir, on top of a Custom box for anything else. A six-option select
  // here could keep such a label but never write one, so this was the only
  // screen in the app that could not spell what the screen that created the
  // row had just written: a gallery row filed as 'newborn' could not be
  // corrected to 'boudoir' at all.
  if (!editsContractType) {
    return (
      <InlineField
        label={t.clientDetail.sessionTypeLabel}
        value={storedLabel}
        helpText={t.clientDetail.sessionLabelHelp}
        normalize={sessionLabelSlug}
        saving={saving}
        onSave={(v) => onSave({ session_type: cleanSessionLabel(v) })}
      />
    );
  }

  const knownTypes: readonly string[] = CONTRACT_TYPE_ORDER;
  const options = current && !knownTypes.includes(current) ? [current, ...knownTypes] : knownTypes;

  return (
    <Box>
      {label}
      {/* Type, label and Save is three controls, and three controls sharing one
          row on a phone leaves each of them about a third of 375px. Only the
          Other type has the middle one, so only that case stacks. */}
      <Flex
        gap={2}
        align="stretch"
        direction={wantsCustomLabel ? { base: 'column', sm: 'row' } : 'row'}
      >
        <Select
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          // Nothing on the row yet: without a blank option the browser shows
          // the first type as though it had already been chosen.
          placeholder={current === '' ? t.clientDetail.typeNotSet : undefined}
          h="44px"
          bg="white"
          color="gray.800"
          borderColor={dirty ? 'brand.accent' : 'gray.300'}
          // iOS Safari zooms on focus for any control under 16px, so mobile
          // stays at md and desktop drops to sm. Same as InlineField.
          fontSize={{ base: 'md', sm: 'sm' }}
          borderRadius="sm"
          focusBorderColor="brand.accent"
        >
          {options.map((k) => (
            <option key={k} value={k}>
              {typeLabel(k)}
            </option>
          ))}
        </Select>
        {wantsCustomLabel && (
          <Input
            value={labelDraft}
            // Slugged live, the same way the create form slugs the same box, so
            // one shoot is filed under one string wherever it was typed.
            onChange={(e) => setLabelDraft(sessionLabelSlug(e.target.value))}
            placeholder={t.clientDetail.sessionLabelPlaceholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            h="44px"
            bg="white"
            border="1px solid"
            borderColor={dirty ? 'brand.accent' : 'gray.300'}
            color="gray.800"
            fontSize={{ base: 'md', sm: 'sm' }}
            borderRadius="sm"
            _hover={{ borderColor: dirty ? 'brand.accent' : 'gray.400' }}
            _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
          />
        )}
        {dirty && (
          <CTAButton
            onClick={async () => {
              const ok = await onSave({
                session_type: nextLabel,
                contract_template_key: draft,
              });
              // A select has no half-typed state to preserve, so a refused save
              // snaps back to what is actually stored instead of leaving a
              // choice on screen that was never written. The server refuses a
              // type whose required fields are blank (maternity with no due
              // date, Other with no scope) and says which, and that message
              // surfaces in the error box at the top of the page.
              if (ok === false) {
                setDraft(current);
                setLabelDraft(seedLabel);
              }
            }}
            variant="solid"
            size="sm"
            isLoading={saving}
            loadingText={t.clientDetail.saving}
          >
            {t.common.save}
          </CTAButton>
        )}
      </Flex>
      <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
        {wantsCustomLabel
          ? t.clientDetail.sessionTypeHelpCustom
          : t.clientDetail.sessionTypeHelpStandard}
      </Text>
    </Box>
  );
}

/**
 * Settle the few dollars a direct payer was discounted.
 *
 * The server recomputes the amount from the direct payments and refuses
 * anything they did not earn, so this button cannot waive a real balance even
 * if it renders when it should not. It shows its own error inline rather than at the top of the page,
 * because on a phone the top of the page is three screens away.
 */
type MoneyHistoryRow = {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: Record<string, unknown>;
};

/**
 * Who changed this booking's money, when, and from what to what (migration
 * 052, api/_money-history.ts). Folded until asked for, and only fetched then:
 * it is the record you go looking for when a number surprises you, not
 * something to read on every visit. An open history refreshes after any money
 * edit, so the line for the change just made appears under it.
 */
function MoneyHistory({
  portalId,
  adminPassword,
  refreshKey,
}: {
  portalId: string;
  adminPassword: string;
  refreshKey: string;
}) {
  const { t, lang } = useAdminLang();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<MoneyHistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/payment-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword, id: portalId, action: 'history' }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!data.success) throw new Error(data.error || 'failed');
        setRows(data.history ?? []);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, portalId, adminPassword, refreshKey]);

  const money = (v: unknown) =>
    v === null || v === undefined || v === '' ? t.clientDetail.mhNotSet : formatMoney(Number(v));
  const how = (method: unknown) =>
    typeof method === 'string' && method && method !== CARD_FEE_DISCOUNT_METHOD ? method : '';
  const reason = (r: unknown) =>
    r === 'overtime'
      ? t.clientDetail.reasonOvertime
      : r === 'expense'
        ? t.clientDetail.reasonExpense
        : r === 'insurance'
          ? t.clientDetail.reasonInsurance
          : t.clientDetail.reasonOther;
  const tax = (m: unknown) =>
    m === 'added' || m === 'absorbed' || m === 'exempt' ? t.integrations.taxReportModeShort[m] : String(m ?? '');
  const describe = (r: MoneyHistoryRow): string => {
    const d = r.detail ?? {};
    switch (r.action) {
      case 'total':
        return t.clientDetail.mhTotal(money(d.from), money(d.to));
      case 'retainer':
        return t.clientDetail.mhRetainer(money(d.from), money(d.to));
      case 'complimentary':
        return d.to === true ? t.clientDetail.mhFreeOn : t.clientDetail.mhFreeOff;
      case 'sales_tax':
        return t.clientDetail.mhTax(tax(d.from), tax(d.to));
      case 'payment_added':
        return t.clientDetail.mhPaymentAdded(money(d.amount), how(d.method));
      case 'tip_added':
        return t.clientDetail.mhTipAdded(money(d.amount), how(d.method));
      case 'payment_deleted':
        return t.clientDetail.mhPaymentDeleted(money(d.amount), how(d.method));
      case 'discount_waived':
        return t.clientDetail.mhDiscountWaived(money(d.amount));
      case 'charge_added':
        return t.clientDetail.mhChargeAdded(money(d.amount), reason(d.reason));
      case 'charge_deleted':
        return t.clientDetail.mhChargeDeleted(money(d.amount), reason(d.reason));
      case 'insurance':
        if (d.from === null || d.from === undefined) return t.clientDetail.mhInsuranceBilled(money(d.to));
        if (d.to === null || d.to === undefined) return t.clientDetail.mhInsuranceRemoved(money(d.from));
        return t.clientDetail.mhInsuranceChanged(money(d.from), money(d.to));
      case 'booking_deleted':
        return t.clientDetail.mhBookingDeleted;
      default:
        return r.action;
    }
  };
  const when = (iso: string) =>
    new Date(iso).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  return (
    <Box>
      <CTAButton variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
        {open ? t.clientDetail.moneyHistoryHide : t.clientDetail.moneyHistoryShow}
      </CTAButton>
      {open && (
        <Box mt={2}>
          {failed ? (
            <Text fontSize="sm" color="red.600">
              {t.clientDetail.moneyHistoryFailed}
            </Text>
          ) : rows === null ? (
            <Spinner size="sm" color="brand.accent" />
          ) : rows.length === 0 ? (
            <Text fontSize="sm" color="gray.500">
              {t.clientDetail.moneyHistoryEmpty}
            </Text>
          ) : (
            <VStack align="stretch" spacing={2} data-testid="money-history">
              {rows.map((r) => (
                <Box key={r.id} borderLeft="2px solid" borderColor="gray.200" pl={3}>
                  <Text fontSize="sm" color="gray.700">
                    {describe(r)}
                  </Text>
                  <Text fontSize="xs" color="gray.500">
                    {when(r.at)} · {r.actor}
                  </Text>
                </Box>
              ))}
            </VStack>
          )}
        </Box>
      )}
    </Box>
  );
}

function AddPaymentForm({
  portalId,
  adminPassword,
  onAdded,
  remaining,
}: {
  portalId: string;
  adminPassword: string;
  onAdded: () => void;
  /** What is still owed (contract plus charges, minus paid), or null with no total. */
  remaining: number | null;
}) {
  const { t } = useAdminLang();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [note, setNote] = useState('');
  const [paidAt, setPaidAt] = useState('');
  /**
   * A tip settles nothing (migration 043). Logging a cash or Zelle tip used to
   * mean logging it as a payment, which counted it toward the balance and
   * could release photos that had not been paid for.
   */
  const [isTip, setIsTip] = useState(false);
  /**
   * The owner's rule: anything paid above the contract plus its charges is a
   * tip, unless it is a fee added separately. On by default whenever an
   * amount comes in above what is owed, so the split is the easy path and
   * recording the whole sum as payment is the deliberate one.
   */
  const [splitExcess, setSplitExcess] = useState(true);
  const typed = parseFloat(amount);
  const excess =
    !isTip && remaining !== null && Number.isFinite(typed) && typed > remaining
      ? Math.round((typed - remaining) * 100) / 100
      : 0;
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  // Anything typed into any of the four boxes counts. There is nothing stored
  // to compare against here, so "not empty" IS the unsaved test: a composer
  // with an amount in it is a payment that has not been logged.
  useDirtyFlag(
    amount.trim() !== '' || method.trim() !== '' || note.trim() !== '' || paidAt !== '',
    t.clientDetail.unsavedPaymentDraft,
  );

  const reset = () => {
    setAmount('');
    setMethod('');
    setNote('');
    setPaidAt('');
    setIsTip(false);
    setSplitExcess(true);
  };

  const submit = async () => {
    setErr('');
    const n = parseFloat(amount);
    if (!Number.isFinite(n) || n <= 0) {
      setErr(t.clientDetail.enterPositiveAmount);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/payment-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portalId,
          action: 'add',
          amount: n,
          method: method.trim() || null,
          note: note.trim() || null,
          paid_at: paidAt || null,
          kind: isTip ? 'tip' : 'payment',
          split_excess_as_tip: excess > 0 && splitExcess,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        reset();
        onAdded();
      } else {
        // Dict entry returns the phrase without a trailing period; append
        // it here so the visible copy matches the original.
        setErr(data.error || `${t.clientDetail.serverErrorStatus(res.status)}.`);
      }
    } catch {
      setErr(t.common.couldNotReach);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box bg="gray.50" borderRadius="sm" border="1px solid" borderColor="gray.200" p={4}>
      <Text fontSize="xs" color="gray.500" letterSpacing="0.15em" textTransform="uppercase" mb={3}>
        {t.clientDetail.logAPayment}
      </Text>
      <VStack align="stretch" spacing={3}>
        {/* Amount / Method / Date stack vertically on phones so labels stay
            legible and each 44px-tall input has room to breathe. */}
        <SimpleGrid columns={{ base: 1, sm: 3 }} spacing={3}>
          <Box>
            <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.amountLabel}</Text>
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              h={{ base: '44px', sm: '36px' }}
              bg="white"
              fontSize={{ base: 'md', sm: 'sm' }}
              borderRadius="sm"
              _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
            />
          </Box>
          <Box>
            <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.methodLabel}</Text>
            <Input
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              placeholder={t.clientDetail.methodPlaceholder}
              h={{ base: '44px', sm: '36px' }}
              bg="white"
              fontSize={{ base: 'md', sm: 'sm' }}
              borderRadius="sm"
              _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
            />
          </Box>
          <Box>
            <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.dateLabel}</Text>
            <Input
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              h={{ base: '44px', sm: '36px' }}
              bg="white"
              fontSize={{ base: 'md', sm: 'sm' }}
              borderRadius="sm"
              _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
            />
          </Box>
        </SimpleGrid>
        <Box>
          <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.noteLabel}</Text>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.clientDetail.notePlaceholder}
            rows={2}
            bg="white"
            fontSize={{ base: 'md', sm: 'sm' }}
            focusBorderColor="brand.accent"
          />
        </Box>
        <Box>
          <Checkbox isChecked={isTip} onChange={(e) => setIsTip(e.target.checked)} colorScheme="purple" size="md">
            <Text as="span" fontSize="sm" color="gray.700">{t.clientDetail.paymentIsTip}</Text>
          </Checkbox>
          <Text fontSize="xs" color="gray.500" mt={1} ml={6}>{t.clientDetail.paymentIsTipHelp}</Text>
        </Box>
        {excess > 0 && (
          <Box bg="purple.50" border="1px solid" borderColor="purple.100" borderRadius="sm" p={3}>
            <Checkbox isChecked={splitExcess} onChange={(e) => setSplitExcess(e.target.checked)} colorScheme="purple" size="md">
              <Text as="span" fontSize="sm" color="gray.800">{t.clientDetail.paymentSplitExcess(formatMoney(excess))}</Text>
            </Checkbox>
            <Text fontSize="xs" color="gray.600" mt={1} ml={6}>{t.clientDetail.paymentSplitExcessHelp}</Text>
          </Box>
        )}
        {err && <Text fontSize="sm" color="red.500">{err}</Text>}
        <CTAButton onClick={submit} variant="solid" size="sm" isLoading={submitting} loadingText={t.clientDetail.saving}>
          {t.clientDetail.addPayment}
        </CTAButton>
      </VStack>
    </Box>
  );
}

function PaymentRow({
  entry,
  portalId,
  adminPassword,
  onDeleted,
}: {
  entry: PaymentEntry;
  portalId: string;
  adminPassword: string;
  onDeleted: () => void;
}) {
  const { t } = useAdminLang();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  /**
   * A refused delete used to say nothing at all.
   *
   * There was no else branch and no catch: a 500, a stale session or a dropped
   * connection all ended in the same finally, which put the row back exactly
   * as it was and closed the confirmation. The row is still there, the total
   * has not moved and no message appeared, so the only available reading is
   * that the press did not register, and the next thing anyone does is press
   * it again. If the delete had in fact gone through and only the response was
   * lost, the second press hits an entry that is already gone.
   *
   * So it reports like the sub-forms above rather than the page-level red box
   * at the top: that box belongs to reload, patch and markDelivered, it lives
   * a full screen away from these rows, and a failure there is about the whole
   * portal rather than about one line of the payment log.
   *
   * The confirmation deliberately stays open on a failure, so the message and
   * the button that produced it are on screen together and a retry is one
   * press. It closes on success, along with the row itself.
   */
  const del = async () => {
    setSubmitting(true);
    setErr('');
    try {
      const res = await fetch('/api/admin/payment-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portalId,
          action: 'delete',
          entry_id: entry.id,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConfirming(false);
        onDeleted();
      } else {
        setErr(data.error || `${t.clientDetail.serverErrorStatus(res.status)}.`);
      }
    } catch {
      setErr(t.common.couldNotReach);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="gray.100"
      borderRadius="sm"
      px={3}
      py={2.5}
    >
      <Flex justify="space-between" align="center" gap={3} flexWrap="wrap">
        <Box flex="1" minW={0}>
          <HStack spacing={2}>
            {/* A refund or chargeback is money that went back out. It used to
                wear the same green check as a payment, reading "$-100". */}
            <Icon
              as={entry.amount < 0 ? FaUndo : FaCheck}
              color={entry.amount < 0 ? 'orange.500' : isNotMoneyReceived(entry.method) ? 'gray.400' : 'green.500'}
              boxSize={2.5}
            />
            <Text fontSize="sm" fontWeight="500" color={entry.amount < 0 ? 'orange.600' : 'gray.800'}>
              {formatMoney(entry.amount)}
            </Text>
            {entry.kind === 'tip' && (
              <Box
                as="span"
                fontSize="2xs"
                fontWeight="600"
                textTransform="uppercase"
                letterSpacing="0.1em"
                color="purple.600"
                bg="purple.50"
                border="1px solid"
                borderColor="purple.200"
                borderRadius="sm"
                px={1.5}
                py={0.5}
              >
                {t.clientDetail.tipBadge}
              </Box>
            )}
            {entry.method && (
              <Text fontSize="sm" color="gray.500">· {entry.method}</Text>
            )}
            <Text fontSize="sm" color="gray.400">· {formatDate(entry.paid_at)}</Text>
          </HStack>
          {entry.note && (
            <Text fontSize="xs" color="gray.500" mt={0.5}>{entry.note}</Text>
          )}
          {/* Paid stays the credited figure, so a card row on a dual booking
              says how much of it that is, or Paid reads short of the log. */}
          {typeof entry.credited_amount === 'number' && entry.credited_amount !== entry.amount && (
            <Text fontSize="xs" color="gray.500" mt={0.5}>
              {entry.amount > 0
                ? t.clientDetail.cardCredited(formatMoney(entry.credited_amount), formatMoney(entry.amount - entry.credited_amount))
                : t.clientDetail.cardCreditedReversal(formatMoney(Math.abs(entry.credited_amount)))}
            </Text>
          )}
        </Box>
      {confirming ? (
        // Full width on a phone so it drops to its own line. The pair is
        // nowrap and holds about 190px, which on a 320px screen left the text
        // column beside it 18px wide: the note rendered one or two glyphs per
        // line. Wrapping gives the amount, the note and the date the whole
        // first line and costs nothing above md, where the row still reads as
        // one line. Both controls carry a real 44px target on touch, matching
        // the trash button they replace, because the destructive one is the
        // last control on this screen that should be hard to hit accurately.
        <HStack
          spacing={2}
          w={{ base: '100%', md: 'auto' }}
          justify="flex-end"
          flexShrink={0}
        >
          <Box
            as="button"
            onClick={() => { setErr(''); setConfirming(false); }}
            fontSize="xs"
            color="gray.500"
            cursor="pointer"
            bg="transparent"
            border="none"
            px={2}
            minH={{ base: '44px', md: 'auto' }}
          >
            {t.common.cancel}
          </Box>
          <Box
            as="button"
            onClick={del}
            fontSize="xs"
            color="red.600"
            cursor="pointer"
            bg="transparent"
            border="none"
            px={2}
            minH={{ base: '44px', md: 'auto' }}
            disabled={submitting}
          >
            {submitting ? t.clientDetail.deleting : t.clientDetail.confirmDelete}
          </Box>
        </HStack>
      ) : entry.source === 'stripe' ? (
        // A card payment is Stripe's record of money that moved, and the
        // server refuses to delete one (a refund is made in Stripe and arrives
        // as its own row). A button that can only end in an error is worse
        // than none.
        null
      ) : (
        // Delete icon needs a real 44x44 tap target on mobile. A bare 12px
        // icon inside a hair-thin Box was impossible to hit reliably.
        <IconButton
          aria-label={t.clientDetail.deletePaymentAria}
          onClick={() => setConfirming(true)}
          icon={<Icon as={FaTrash} boxSize={3} />}
          variant="ghost"
          size="sm"
          minW={{ base: '44px', md: 'auto' }}
          minH={{ base: '44px', md: 'auto' }}
          color="gray.400"
          _hover={{ color: 'red.500', bg: 'transparent' }}
          sx={{ WebkitTapHighlightColor: 'transparent' }}
        />
      )}
      </Flex>
      {/* BELOW the flex row, at full row width, not inside the text column.
          Sharing that column with the confirm pair squeezes it to ~18px on a
          320px screen, and the Russian message (the admin's default language)
          shreds into one Cyrillic character per line. This is the one sentence
          the user has to be able to read, so it gets the whole row. */}
      {err && (
        <Text fontSize="xs" color="red.500" mt={1.5}>{err}</Text>
      )}
    </Box>
  );
}

/**
 * Add a charge: extra time, or a cost paid on the day.
 *
 * Shaped like AddPaymentForm above on purpose, with two differences that
 * matter. The reason is a picker rather than free text, because it is a
 * checked column and it is the label the client reads. And the note is
 * required: the reason alone tells the client "Expense", which explains
 * nothing, while "Parking at the venue" is a receipt they can agree with.
 * The placeholder changes with the reason so there is always an example of
 * the right shape of answer on screen.
 */
function AddChargeForm({
  portalId,
  adminPassword,
  onAdded,
}: {
  portalId: string;
  adminPassword: string;
  onAdded: () => void;
}) {
  const { t } = useAdminLang();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState<ChargeReason>('overtime');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  // The reason is deliberately not part of this: it arrives pre-picked at
  // 'overtime', so counting it would make a glance at the dropdown look like
  // typed work and raise the warning on a screen nobody had written on.
  useDirtyFlag(
    amount.trim() !== '' || note.trim() !== '',
    t.clientDetail.unsavedChargeDraft,
  );

  const submit = async () => {
    setErr('');
    const n = parseFloat(amount);
    if (!Number.isFinite(n) || n <= 0) {
      setErr(t.clientDetail.enterPositiveAmount);
      return;
    }
    if (!note.trim()) {
      setErr(t.clientDetail.chargeNoteRequired);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/payment-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portalId,
          action: 'add-charge',
          amount: n,
          reason,
          note: note.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAmount('');
        setNote('');
        setReason('overtime');
        onAdded();
      } else {
        setErr(data.error || `${t.clientDetail.serverErrorStatus(res.status)}.`);
      }
    } catch {
      setErr(t.common.couldNotReach);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box bg="gray.50" borderRadius="sm" border="1px solid" borderColor="gray.200" p={4}>
      <Text fontSize="xs" color="gray.500" letterSpacing="0.15em" textTransform="uppercase" mb={1}>
        {t.clientDetail.addACharge}
      </Text>
      <Text fontSize="xs" color="gray.500" fontWeight="300" mb={3}>
        {t.clientDetail.addAChargeHelp}
      </Text>
      <VStack align="stretch" spacing={3}>
        <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
          <Box>
            <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.amountLabel}</Text>
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              h={{ base: '44px', sm: '36px' }}
              bg="white"
              fontSize={{ base: 'md', sm: 'sm' }}
              borderRadius="sm"
              _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
            />
          </Box>
          <Box>
            <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.reasonLabel}</Text>
            <Select
              value={reason}
              onChange={(e) => setReason(e.target.value as ChargeReason)}
              h={{ base: '44px', sm: '36px' }}
              bg="white"
              fontSize={{ base: 'md', sm: 'sm' }}
              borderRadius="sm"
              focusBorderColor="brand.accent"
            >
              <option value="overtime">{t.clientDetail.reasonOvertime}</option>
              <option value="expense">{t.clientDetail.reasonExpense}</option>
              <option value="other">{t.clientDetail.reasonOther}</option>
            </Select>
          </Box>
        </SimpleGrid>
        <Box>
          <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.500" mb={1}>{t.clientDetail.chargeNoteLabel}</Text>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.clientDetail.chargeNotePlaceholder[reason]}
            h={{ base: '44px', sm: '36px' }}
            bg="white"
            fontSize={{ base: 'md', sm: 'sm' }}
            borderRadius="sm"
            _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
          />
          <Text fontSize="xs" color="gray.500" mt={1.5} fontWeight="300">
            {t.clientDetail.chargeNoteHelp}
          </Text>
        </Box>
        {err && <Text fontSize="sm" color="red.500">{err}</Text>}
        <CTAButton onClick={submit} variant="solid" size="sm" isLoading={submitting} loadingText={t.clientDetail.saving}>
          {t.clientDetail.addCharge}
        </CTAButton>
      </VStack>
    </Box>
  );
}

/**
 * One charge, deletable. Undoing a charge is a delete rather than a negative
 * correction, so this row is the only way back out, which is why it carries
 * the same two-step confirm PaymentRow does.
 */
function ChargeRow({
  entry,
  portalId,
  adminPassword,
  onDeleted,
}: {
  entry: ChargeEntry;
  portalId: string;
  adminPassword: string;
  onDeleted: () => void;
}) {
  const { t } = useAdminLang();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  // A reason this bundle does not recognise falls through to the generic
  // label rather than rendering the raw storage value at Vero.
  const reasonLabel =
    entry.reason === 'overtime'
      ? t.clientDetail.reasonOvertime
      : entry.reason === 'expense'
        ? t.clientDetail.reasonExpense
        : entry.reason === 'insurance'
          ? t.clientDetail.reasonInsurance
          : t.clientDetail.reasonOther;

  // Carried the identical silent-failure bug as PaymentRow above, for the
  // identical reason: it was written by copying that handler. Same treatment,
  // and the stakes are marginally higher here, because a charge is money the
  // client is being asked for and every line is printed in their own portal.
  const del = async () => {
    setSubmitting(true);
    setErr('');
    try {
      const res = await fetch('/api/admin/payment-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portalId,
          action: 'delete-charge',
          charge_id: entry.id,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConfirming(false);
        onDeleted();
      } else {
        setErr(data.error || `${t.clientDetail.serverErrorStatus(res.status)}.`);
      }
    } catch {
      setErr(t.common.couldNotReach);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="gray.100"
      borderRadius="sm"
      px={3}
      py={2.5}
    >
      <Flex justify="space-between" align="center" gap={3} flexWrap="wrap">
        <Box flex="1" minW={0}>
          <HStack spacing={2} flexWrap="wrap">
            <Text fontSize="sm" fontWeight="500" color="gray.800">
              +{formatMoney(entry.amount)}
            </Text>
            <Text fontSize="sm" color="gray.500">· {reasonLabel}</Text>
            <Text fontSize="sm" color="gray.400">· {formatDate(entry.charged_at)}</Text>
          </HStack>
          {entry.note && (
            <Text fontSize="xs" color="gray.500" mt={0.5}>{entry.note}</Text>
          )}
        </Box>
      {confirming ? (
        // Same wrap and the same 44px targets as the payment row above, and
        // for the same measured reason.
        <HStack
          spacing={2}
          w={{ base: '100%', md: 'auto' }}
          justify="flex-end"
          flexShrink={0}
        >
          <Box
            as="button"
            onClick={() => { setErr(''); setConfirming(false); }}
            fontSize="xs"
            color="gray.500"
            cursor="pointer"
            bg="transparent"
            border="none"
            px={2}
            minH={{ base: '44px', md: 'auto' }}
          >
            {t.common.cancel}
          </Box>
          <Box
            as="button"
            onClick={del}
            fontSize="xs"
            color="red.600"
            cursor="pointer"
            bg="transparent"
            border="none"
            px={2}
            minH={{ base: '44px', md: 'auto' }}
            disabled={submitting}
          >
            {submitting ? t.clientDetail.deleting : t.clientDetail.confirmDelete}
          </Box>
        </HStack>
      ) : (
        <IconButton
          aria-label={t.clientDetail.deleteChargeAria}
          onClick={() => setConfirming(true)}
          icon={<Icon as={FaTrash} boxSize={3} />}
          variant="ghost"
          size="sm"
          minW={{ base: '44px', md: 'auto' }}
          minH={{ base: '44px', md: 'auto' }}
          color="gray.400"
          _hover={{ color: 'red.500', bg: 'transparent' }}
          sx={{ WebkitTapHighlightColor: 'transparent' }}
        />
      )}
      </Flex>
      {/* Same placement as the payment row: below the flex row at full width,
          so the Russian message stays readable at 320px. */}
      {err && (
        <Text fontSize="xs" color="red.500" mt={1.5}>{err}</Text>
      )}
    </Box>
  );
}

/**
 * Onboarding status + technical-support actions for full-mode portals.
 * Shows whether the client has completed welcome (set a password) or
 * is still pending an invite. Provides:
 *   - Resend invite (regenerates setup_token, sends a fresh email)
 *   - Manual password override (for clients who lost their password)
 */
function AccountSection({
  portal,
  adminPassword,
  onChanged,
}: {
  portal: PortalDetail;
  adminPassword: string;
  onChanged: () => void;
}) {
  const { t } = useAdminLang();
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [overridePassword, setOverridePassword] = useState('');
  const [overriding, setOverriding] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideMessage, setOverrideMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Closing the panel with Cancel leaves the typed password in state, and it
  // is posted if she reopens and saves, so the panel being open is part of the
  // test rather than the whole of it being a fresh box.
  useDirtyFlag(overrideOpen && overridePassword !== '', t.clientDetail.unsavedClientPassword);

  const handleResend = async () => {
    setResending(true);
    setResendMessage(null);
    try {
      const res = await fetch('/api/admin/resend-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portal.id }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // client_email is user data, pass it into the dict function as-is.
        setResendMessage({ kind: 'ok', text: t.clientDetail.inviteResent(portal.client_email ?? '') });
        onChanged();
      } else {
        setResendMessage({ kind: 'err', text: data.error || `${t.clientDetail.serverErrorStatus(res.status)}.` });
      }
    } catch {
      setResendMessage({ kind: 'err', text: t.common.couldNotReach });
    } finally {
      setResending(false);
    }
  };

  const handleOverride = async () => {
    setOverrideMessage(null);
    if (overridePassword.length < 6) {
      setOverrideMessage({ kind: 'err', text: t.clientDetail.passwordTooShort });
      return;
    }
    setOverriding(true);
    try {
      const res = await fetch('/api/admin/portal-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portal.id,
          patch: { set_client_password: overridePassword },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setOverrideMessage({
          kind: 'ok',
          text: t.clientDetail.passwordSetOk,
        });
        setOverridePassword('');
        setOverrideOpen(false);
        onChanged();
      } else {
        setOverrideMessage({ kind: 'err', text: data.error || `${t.clientDetail.serverErrorStatus(res.status)}.` });
      }
    } catch {
      setOverrideMessage({ kind: 'err', text: t.common.couldNotReach });
    } finally {
      setOverriding(false);
    }
  };

  return (
    <Section title={t.clientDetail.sectionAccount} icon={FaCog} hue="gray">
      <VStack align="stretch" spacing={4}>
        {/* Account status + Resend Invite, stacks on mobile so the CTA
            spans full width and doesn't orphan under the badge. */}
        <Stack
          direction={{ base: 'column', md: 'row' }}
          align={{ base: 'stretch', md: 'center' }}
          justify={{ base: 'flex-start', md: 'space-between' }}
          spacing={{ base: 3, md: 4 }}
        >
          <Box>
            <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
              {t.clientDetail.status}
            </Text>
            {portal.client_has_password ? (
              <Badge colorScheme="green" variant="subtle" fontSize="xs">{t.clientDetail.accountActive}</Badge>
            ) : portal.setup_token ? (
              <Badge colorScheme="orange" variant="subtle" fontSize="xs">{t.clientDetail.accountInvitePending}</Badge>
            ) : (
              <Badge colorScheme="gray" variant="subtle" fontSize="xs">{t.clientDetail.noAccount}</Badge>
            )}
            {/* "Invite pending" alone cannot tell a client who is slow from a
                client who never got the email. This asks Resend what actually
                happened to it, which is only possible now that the id is
                stored rather than living for a few seconds in a browser tab. */}
            {!portal.client_has_password && portal.invite_email_id && (
              <InviteDelivery emailId={portal.invite_email_id} sentAt={portal.invite_sent_at} />
            )}
          </Box>
          {!portal.client_has_password && (
            <Box w={{ base: '100%', md: 'auto' }}>
              <CTAButton
                onClick={handleResend}
                variant="outline"
                size="sm"
                isLoading={resending}
                loadingText={t.clientDetail.sending}
                fullWidth={{ base: true, md: false }}
              >
                {t.clientDetail.resendInvite}
              </CTAButton>
            </Box>
          )}
        </Stack>

        {resendMessage && (
          <Text fontSize="xs" color={resendMessage.kind === 'ok' ? 'green.600' : 'red.500'}>
            {resendMessage.text}
          </Text>
        )}

        {/* Password override, for when the client lost their password.
            Always available (even before they finish onboarding) because
            we can use it to "complete onboarding on their behalf" too. */}
        <Box>
          {/* Password label/help + Set-Password toggle, same stacking
              pattern so the CTA drops below the multi-line copy on
              mobile rather than getting shoved into an unreadable column. */}
          <Stack
            direction={{ base: 'column', md: 'row' }}
            align={{ base: 'stretch', md: 'center' }}
            justify={{ base: 'flex-start', md: 'space-between' }}
            spacing={{ base: 3, md: 4 }}
          >
            <Box>
              <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em" mb={1}>
                {t.clientDetail.passwordLabel}
              </Text>
              <Text fontSize="sm" color="gray.600" fontWeight="300">
                {t.clientDetail.accountPasswordHelp}
              </Text>
            </Box>
            <Box w={{ base: '100%', md: 'auto' }}>
              <CTAButton
                onClick={() => setOverrideOpen((o) => !o)}
                variant="outline"
                size="sm"
                fullWidth={{ base: true, md: false }}
              >
                {overrideOpen ? t.common.cancel : t.clientDetail.setPassword}
              </CTAButton>
            </Box>
          </Stack>
          {overrideOpen && (
            <Flex gap={2} mt={3} align="stretch" direction={{ base: 'column', sm: 'row' }}>
              <Input
                type="text"
                value={overridePassword}
                onChange={(e) => setOverridePassword(e.target.value)}
                placeholder={t.clientDetail.passwordMinPlaceholder}
                h={{ base: '44px', sm: '40px' }}
                bg="white"
                fontSize={{ base: 'md', sm: 'sm' }}
                _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
              />
              <CTAButton
                onClick={handleOverride}
                variant="solid"
                size="sm"
                isLoading={overriding}
                loadingText={t.clientDetail.saving}
              >
                {t.common.save}
              </CTAButton>
            </Flex>
          )}
          {overrideMessage && (
            <Text fontSize="xs" color={overrideMessage.kind === 'ok' ? 'green.600' : 'red.500'} mt={2}>
              {overrideMessage.text}
            </Text>
          )}
        </Box>
      </VStack>
    </Section>
  );
}

/**
 * The client's sessions as tabs, the open one solid, and the package they
 * were booked as when they all belong to one. Switching goes through
 * onOpenClient, which Admin.tsx routes through its unsaved-work guard.
 */
function ClientSessionsStrip({
  portal,
  onOpenClient,
}: {
  portal: PortalDetail;
  onOpenClient?: (id: string) => void;
}) {
  const { t, lang } = useAdminLang();
  const all = [
    {
      id: portal.id,
      type: portal.contract_template_key ?? null,
      event_date: portal.event_date,
      price: portal.contract_total_amount ?? null,
      regular: portal.regular_amount ?? null,
      package_id: portal.package_id ?? null,
    },
    ...(portal.same_client_bookings ?? []).map((b) => ({
      id: b.id,
      type: b.contract_template_key ?? b.session_type ?? null,
      event_date: b.event_date,
      price: b.contract_total_amount ?? null,
      regular: b.regular_amount ?? null,
      package_id: b.package_id ?? null,
    })),
  ].sort((a, b) => {
    const da = a.event_date ? new Date(a.event_date).getTime() : Infinity;
    const db = b.event_date ? new Date(b.event_date).getTime() : Infinity;
    return da - db;
  });
  // Only when every session is in the same package and each knows both prices.
  const pkg = portal.package_id;
  const inPackage = pkg && all.every((s) => s.package_id === pkg && s.price !== null && s.regular !== null);
  const price = all.reduce((sum, s) => sum + (s.price ?? 0), 0);
  const regular = all.reduce((sum, s) => sum + (s.regular ?? 0), 0);

  return (
    <Box mt={4} mb={4} data-testid="client-sessions-strip">
      <Text fontSize="xs" color="gray.500" textTransform="uppercase" letterSpacing="0.15em" mb={2}>
        {t.clientDetail.clientSessionsLabel}
      </Text>
      <Flex gap={2} wrap="wrap">
        {all.map((s) => (
          <CTAButton
            key={s.id}
            variant={s.id === portal.id ? 'solid' : 'outline'}
            size="sm"
            onClick={() => {
              if (s.id !== portal.id) onOpenClient?.(s.id);
            }}
          >
            {[typeLabel(s.type) || t.clientDetail.unnamed, s.event_date ? fmtAdminDate(s.event_date, lang) : null].filter(Boolean).join(' · ')}
          </CTAButton>
        ))}
      </Flex>
      {inPackage && regular > price && (
        <Text fontSize="sm" color="green.700" mt={2} data-testid="client-sessions-package">
          {t.clientDetail.clientSessionsPackage(formatMoney(price), formatMoney(regular), formatMoney(regular - price))}
        </Text>
      )}
    </Box>
  );
}

/**
 * Editable form of the same contract variables that were collected at
 * portal-creation time. Shown only while contract_status === 'pending';
 * once signed, the contract body is frozen and this disappears.
 *
 * Saving re-renders the contract template with the new variables and
 * persists the new body so the client sees the updated text on their
 * next portal load.
 *
 * Field keys must match the variable names used in the contract
 * template, they round-trip into and out of contract_variables.
 */
function EditContractVariables({
  portal,
  adminPassword,
  onSaved,
}: {
  portal: PortalDetail;
  adminPassword: string;
  onSaved: () => void;
}) {
  const { t } = useAdminLang();
  const [open, setOpen] = useState(false);
  const [vars, setVars] = useState<Record<string, string>>(portal.contract_variables ?? {});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // Second step of the save, see the panel at the bottom of this component.
  const [confirmSave, setConfirmSave] = useState(false);

  // Resync local form state if a parent reload pulled in fresh variables.
  useEffect(() => {
    setVars(portal.contract_variables ?? {});
  }, [portal.contract_variables]);

  /**
   * Which variables differ from what is stored, compared by VALUE.
   *
   * Every reload hands this component a brand new contract_variables object,
   * so an identity check would call the form dirty on arrival and the leave
   * warning would fire on a screen she had only looked at. The union of both
   * key sets covers a field the template added after this portal was created:
   * it renders blank, is absent from `vars` until she types in it, and must
   * not count until she does.
   *
   * Reported even while the panel is collapsed, because Hide does not throw
   * the draft away: the typing is still sitting in state waiting for a Save.
   */
  const savedVars = portal.contract_variables ?? {};
  const changedCount = Array.from(
    new Set([...Object.keys(savedVars), ...Object.keys(vars)]),
  ).filter((k) => (vars[k] ?? '') !== (savedVars[k] ?? '')).length;
  useDirtyFlag(changedCount > 0, t.clientDetail.unsavedContractFields(changedCount));

  /**
   * Label and help text for one clause switch.
   *
   * The create form's dictionary first, because Vero's panel runs in Russian
   * and the two screens flip the same flags, then OPTIONAL_CLAUSES as the
   * English fallback for a clause added to a spec before it was translated,
   * and the raw flag name last. Duplicating this wording here instead would
   * mean two screens describing the same contract clause differently.
   *
   * maternity_clauses_enabled is in the dictionary but not in OPTIONAL_CLAUSES:
   * its type forces it on, so it has never been a checkbox on the create form,
   * and this screen is the only one that prints it.
   */
  const clauseCopy = (key: string): { label: string; help: string } => {
    const translated = (
      t.newClient.clauses as Record<string, { label: string; help: string } | undefined>
    )[key];
    const registry: { label: string; helpText: string } | undefined = OPTIONAL_CLAUSES[key];
    return {
      label: translated?.label ?? registry?.label ?? key,
      help: translated?.help ?? registry?.helpText ?? '',
    };
  };

  // Combine the variables already saved on the portal with every
  // {{var}} reference in the current template. That way:
  //  - Existing variables show up populated (so she can edit typos).
  //  - Variables added to the template AFTER this portal was created
  //    (e.g. responsible_party_name) show up as empty fields so she
  //    can fill them in without having to recreate the portal.
  const templateSpec = templateSpecFor(portal.contract_template_key);
  const templateKeys = templateSpec ? extractVariableKeys(templateSpec.template) : [];

  // extractVariableKeys only finds {{tokens}}, and the clause switches are not
  // tokens: a clause is named in its section's require list and nowhere in the
  // text itself. So without this they surface here only when the creation form
  // happened to save one, which is backwards. The clauses are exactly how the
  // six types differ, and a clause Vero cannot switch on for a pending contract
  // is a clause that silently never reaches the client.
  //
  // They are checkboxes and never text boxes. pruneEmptyOptionalSections keeps
  // a section when its flag is ANY non-blank string, so the word "no" typed
  // into minors_clause_enabled switched the clause ON, and on a pending wedding
  // a single character typed into two_camera_enabled added the two-camera
  // clause to a contract waiting to be signed. A checkbox writes 'yes' or ''
  // and nothing else.
  const offeredClauses = templateSpec?.optionalClauses ?? [];
  // Forced on by the type itself (family always carries the minor and illness
  // clauses), so they are stated, not offered: the server merges them back in
  // under whatever is posted, and a box that appears to clear them would be
  // lying about what the client is going to sign.
  const forcedClauses = Object.keys(templateSpec?.defaultVariables ?? {});
  // Flags left behind by a type this portal used to be. Shown ONLY when they
  // are already on, so they can be switched off and never switched on: the five
  // session types share one body, so a maternity portal changed to portrait
  // keeps printing MATERNITY SESSION GUIDELINES until somebody clears the flag,
  // and nothing else on this screen can reach it. Read from the SAVED
  // variables, not the draft, so a row does not vanish under her finger the
  // moment she unticks it.
  const strandedClauses = Object.entries(portal.contract_variables ?? {})
    .filter(
      ([k, v]) =>
        ALL_CLAUSE_KEYS.has(k) &&
        typeof v === 'string' &&
        v.trim().length > 0 &&
        !offeredClauses.includes(k) &&
        !forcedClauses.includes(k),
    )
    .map(([k]) => k);

  // This portal's own type, not every type's. Listing all six put due_date and
  // session_scope rows on a pending WEDDING, where neither appears in the
  // template: typing in them did nothing visible and wrote dead keys into
  // contract_variables, and wedding is the one type that must look exactly as
  // it always has. requiredVariablesFor stays in the union because a required
  // field is not guaranteed to be a {{token}}; every one of them is today, so
  // this adds no row to any type and changes nothing for wedding.
  //
  // Switching a pending WEDDING straight to maternity or Other is still
  // refused server-side for the field it has never collected. The way through
  // is one hop: the five session types share a single body, so any of them
  // exposes due_date and session_scope here, and wedding to portrait to
  // maternity gets there without re-creating the client.
  const ownRequiredKeys = requiredVariablesFor(portal.contract_template_key);
  // Clause flags are never free text, whichever list they came from. Nor is
  // the money: total_amount, retainer_amount and remaining_balance are written
  // from the Total and Retainer fields on every save (_portal-update.ts), so a
  // box here could only show a figure the server will overwrite, and before
  // that it let the contract say one price while checkout charged another.
  const valueKeys = Array.from(
    new Set([...Object.keys(vars), ...templateKeys, ...ownRequiredKeys]),
  )
    .filter((k) => !ALL_CLAUSE_KEYS.has(k) && !DERIVED_MONEY_KEYS.has(k))
    .sort();
  /**
   * PRICE REVIEW ticks itself, or refuses to be ticked.
   *
   * The clause opens by stating, in the contract the client signs, that it
   * "applies only because the Event Date falls more than three hundred and
   * sixty five (365) days after the date this Agreement is signed". So on a
   * booking inside a year the clause is not merely unnecessary, its first
   * sentence is FALSE. A checkbox that lets it be ticked anyway lets a
   * contract contradict itself.
   *
   * And the other way round it was pure memory: the box sat blank on a
   * two-year booking and nothing anywhere said so. A price agreed in one year
   * and honoured in another, because a checkbox was not noticed.
   *
   * So the date decides. Beyond 365 days it ticks itself and can still be
   * turned off, because locking a price is a legitimate goodwill choice and
   * this is the owner's call, not the form's. Inside 365 days it is shown and
   * disabled, rather than hidden, so the reason is visible instead of the row
   * silently not existing.
   */
  const PRICE_REVIEW_KEY = 'price_review_enabled';
  const priceReviewDaysOut = (() => {
    const raw = portal.event_date;
    if (!raw) return null;
    const iso = typeof raw === 'string' ? raw.slice(0, 10) : new Date(raw).toISOString().slice(0, 10);
    const t = new Date(`${iso}T00:00:00Z`).getTime();
    if (Number.isNaN(t)) return null;
    return Math.round((t - Date.now()) / 86_400_000);
  })();
  const priceReviewApplies = priceReviewDaysOut !== null && priceReviewDaysOut > 365;

  const clauseRows = [
    ...forcedClauses.map((key) => ({ key, kind: 'forced' as const })),
    ...offeredClauses.map((key) => ({ key, kind: 'offered' as const })),
    ...strandedClauses.map((key) => ({ key, kind: 'stranded' as const })),
  ];

  // This screen edits a contract that already exists, so it never ticks or
  // unticks the box by itself. It used to, on load, and a client page Vero
  // had only opened reported "1 contract field" unsaved and asked her to
  // discard it (2026-10-23, a wedding 380 days out created with the box
  // off). The New Client form still decides it from the date; here the
  // mismatch is SAID, next to the box, and changing it is her click.
  const priceReviewStoredOn = (savedVars[PRICE_REVIEW_KEY] ?? '').trim().length > 0;

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/portal-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          id: portal.id,
          patch: { contract_variables: vars },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({ kind: 'ok', text: t.clientDetail.contractUpdatedOk });
        setConfirmSave(false);
        onSaved();
      } else {
        setMessage({ kind: 'err', text: data.error || `${t.clientDetail.serverErrorStatus(res.status)}.` });
      }
    } catch {
      setMessage({ kind: 'err', text: t.common.couldNotReach });
    } finally {
      setSaving(false);
    }
  };

  if (valueKeys.length === 0 && clauseRows.length === 0) {
    // No keys in vars AND no template keys (would only happen if the
    // template key on this portal is unknown). Direct edit fallback.
    return (
      <Box mt={3} p={3} bg="yellow.50" border="1px solid" borderColor="yellow.200" borderRadius="sm">
        <Text fontSize="xs" color="yellow.800">
          {t.clientDetail.editContractUnknownTemplate}
        </Text>
      </Box>
    );
  }

  return (
    <Box mt={3} pt={3} borderTop="1px solid" borderColor="gray.100">
      <Flex justify="space-between" align="center" mb={2} wrap="wrap" gap={2}>
        <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="0.15em">
          {t.clientDetail.editContractTitle}
        </Text>
        {/* CTAButton, not bare text. This was a hand rolled 17px line of gold
            with no minimum height, which made it the smallest tap target on a
            screen used mostly from a phone, and the only control here that
            was not one of the four house rungs. ghost is the tertiary rung. */}
        <CTAButton
          onClick={() => {
            // Hide packs the confirmation away with the fields it belongs to.
            // Left standing, it would be the first thing on screen the next
            // time she opened the panel, asking her to agree to a rewrite she
            // had not asked for yet.
            setConfirmSave(false);
            setOpen((o) => !o);
          }}
          variant="ghost"
          size="sm"
        >
          {open ? t.clientDetail.editContractHide : t.clientDetail.editContractEditFields}
        </CTAButton>
      </Flex>
      <Text fontSize="xs" color="gray.500" mb={3} fontWeight="300">
        {t.clientDetail.editContractHint}
      </Text>

      {open && (
        <VStack align="stretch" spacing={3}>
          {valueKeys.map((k) => {
            const value = vars[k] ?? '';
            /**
             * Ask the TEMPLATE what shape the field is, rather than guessing
             * from the value's length.
             *
             * This panel builds its rows from extractVariableKeys and never
             * consulted spec.fields, so a field declared `type: 'textarea'`
             * got a single-line Input whenever its current value was short,
             * which for a NEW field means always. session_schedule wants one
             * line per place and could not be given one: the box silently ate
             * the newline. The previous answer to this was hard-coding
             * `additional_notes` into the test; reading the declaration fixes
             * that one too, and the next one for free.
             */
            const declaredLong =
              templateSpec?.fields?.some((f) => f.key === k && f.type === 'textarea') ?? false;
            const isLong = declaredLong || value.length > 80;
            return (
              <Box key={k}>
                <Text fontSize={{ base: 'xs', md: '2xs' }} color="brand.accent" letterSpacing="0.15em" textTransform="uppercase" mb={1}>
                  {k}
                </Text>
                {isLong ? (
                  <Textarea
                    value={value}
                    onChange={(e) => setVars((v) => ({ ...v, [k]: e.target.value }))}
                    rows={3}
                    bg="white"
                    fontSize={{ base: 'md', sm: 'sm' }}
                    focusBorderColor="brand.accent"
                  />
                ) : (
                  <Input
                    value={value}
                    onChange={(e) => setVars((v) => ({ ...v, [k]: e.target.value }))}
                    h={{ base: '44px', sm: '38px' }}
                    bg="white"
                    fontSize={{ base: 'md', sm: 'sm' }}
                    _focus={{ borderColor: 'brand.accent', boxShadow: '0 0 0 1px #c9a96e' }}
                  />
                )}
              </Box>
            );
          })}

          {clauseRows.length > 0 && (
            <Box pt={2} borderTop="1px solid" borderColor="gray.100">
              <Text fontSize={{ base: 'xs', md: '2xs' }} color="gray.400" letterSpacing="0.15em" textTransform="uppercase" mb={1}>
                {t.clientDetail.contractClauses}
              </Text>
              <Text fontSize="xs" color="gray.500" mb={3} fontWeight="300">
                {t.clientDetail.contractClausesHint}
              </Text>
              <VStack align="stretch" spacing={3}>
                {clauseRows.map(({ key, kind }) => {
                  const copy = clauseCopy(key);
                  // The pruner's own test, so the box says exactly what the
                  // rendered contract is going to do. A forced clause reads as
                  // on whatever is stored, because the server merges the type's
                  // default back in underneath whatever this form posts.
                  const on = kind === 'forced' || (vars[key] ?? '').trim().length > 0;
                  return (
                    <Checkbox
                      key={key}
                      isChecked={on}
                      isReadOnly={kind === 'forced'}
                      // Still possible to untick a clause the date has made
                      // untrue, never possible to tick one on.
                      isDisabled={key === PRICE_REVIEW_KEY && !priceReviewApplies && !on}
                      onChange={(e) => {
                        // isReadOnly already swallows this for a forced clause.
                        // Belt and braces anyway: the two clauses that are
                        // forced on by default are the minor and illness ones
                        // on a family booking, and those are exactly the two
                        // nobody notices are missing until they matter.
                        if (kind === 'forced') return;
                        setVars((v) => ({ ...v, [key]: e.target.checked ? 'yes' : '' }));
                      }}
                      colorScheme="yellow"
                      alignItems="flex-start"
                    >
                      <Box>
                        <Text fontSize="sm" color="gray.700" fontWeight="500">
                          {copy.label}
                        </Text>
                        <Text fontSize="xs" color="gray.500" fontWeight="300" mt={1} lineHeight="1.5">
                          {copy.help}
                        </Text>
                        {kind === 'forced' && (
                          <Text fontSize="xs" color="gray.400" fontWeight="300" mt={1}>
                            {t.clientDetail.clauseAlwaysOn(
                              typeLabel(portal.contract_template_key),
                            )}
                          </Text>
                        )}
                        {key === PRICE_REVIEW_KEY && (
                          <Text
                            fontSize="xs"
                            color={
                              priceReviewDaysOut !== null && priceReviewApplies !== priceReviewStoredOn
                                ? 'orange.600'
                                : priceReviewApplies
                                  ? 'green.600'
                                  : 'gray.400'
                            }
                            fontWeight="300"
                            mt={1}
                            data-testid="price-review-note"
                          >
                            {priceReviewDaysOut === null
                              ? t.clientDetail.priceReviewNoDate
                              : priceReviewApplies && !priceReviewStoredOn
                                ? t.clientDetail.priceReviewSuggestOn(priceReviewDaysOut)
                                : !priceReviewApplies && priceReviewStoredOn
                                  ? t.clientDetail.priceReviewMustOff(priceReviewDaysOut)
                                  : priceReviewApplies
                                    ? t.clientDetail.priceReviewOn(priceReviewDaysOut)
                                    : t.clientDetail.priceReviewOff(priceReviewDaysOut)}
                          </Text>
                        )}
                        {kind === 'stranded' && (
                          <Text fontSize="xs" color="orange.600" fontWeight="300" mt={1}>
                            {t.clientDetail.clauseStranded}
                          </Text>
                        )}
                      </Box>
                    </Checkbox>
                  );
                })}
              </VStack>
            </Box>
          )}

          {message && (
            <Text fontSize="xs" color={message.kind === 'ok' ? 'green.600' : 'red.500'}>
              {message.text}
            </Text>
          )}

          {/* One press used to write all two dozen fields back and rebuild the
              contract body from the template, with nothing said first and no
              way back afterwards.

              The exposure is smaller than it looks, and the confirmation is
              sized to match. This whole component renders only while
              contract_status is 'pending' (see the call site in the Contract
              section), and _portal-update.ts skips the re-render entirely on a
              frozen row, so a SIGNED contract cannot be rewritten from here by
              any route: there is no editor on screen, and the post would be
              ignored if there were. Nobody has agreed to this document yet.

              What is left is still worth stopping for. The client may well
              have opened the contract already, the post REPLACES
              contract_variables wholesale rather than merging, and the body is
              re-rendered from the current template, so this is the screen's
              only irreversible save. So: one extra press, and a line that says
              how many fields are going and what happens to the client's copy.
              Inline and two-step like every other confirmation in this file,
              because there is no modal or toast anywhere in it. */}
          {confirmSave ? (
            <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="sm" p={4}>
              <Text fontSize="sm" fontWeight="500" color="orange.800" mb={1}>
                {t.clientDetail.contractSaveConfirmHeading}
              </Text>
              <Text fontSize="sm" color="orange.900" fontWeight="300" mb={4}>
                {/* Every field on the form, not just the edited ones: all of
                    them are posted, and the body is rebuilt from all of
                    them. */}
                {t.clientDetail.contractSaveConfirmBody(valueKeys.length + clauseRows.length)}
              </Text>
              <Stack direction={{ base: 'column-reverse', md: 'row' }} spacing={2}>
                <CTAButton onClick={() => setConfirmSave(false)} variant="ghost" size="sm">
                  {t.common.cancel}
                </CTAButton>
                <CTAButton
                  onClick={handleSave}
                  variant="solid"
                  size="sm"
                  isLoading={saving}
                  loadingText={t.clientDetail.saving}
                >
                  {t.clientDetail.contractSaveConfirmCta}
                </CTAButton>
              </Stack>
            </Box>
          ) : (
            <CTAButton
              onClick={() => {
                setMessage(null);
                setConfirmSave(true);
              }}
              variant="solid"
              size="sm"
            >
              {t.clientDetail.saveContractChanges}
            </CTAButton>
          )}
        </VStack>
      )}
    </Box>
  );
}

/**
 * "View Signed Copy" button for admin. Fetches the signed PDF via the
 * admin-auth'd /api/admin/portal-pdf endpoint (mirror of the
 * client's portal/download-contract) and opens it in a new tab.
 *
 * Lets Vero pull a contract up without digging through email.
 */
function ViewSignedPdfButton({
  portalId,
  adminPassword,
}: {
  portalId: string;
  adminPassword: string;
}) {
  const { t } = useAdminLang();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  const handleView = async () => {
    setError('');
    setOpening(true);
    try {
      const res = await fetch('/api/admin/portal-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || t.clientDetail.couldNotOpenStatus(res.status));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      console.error('[admin-portal-pdf] network error:', err);
      setError(t.common.couldNotReach);
    } finally {
      setOpening(false);
    }
  };

  return (
    <Box>
      <CTAButton
        onClick={handleView}
        variant="outline"
        size="sm"
        isLoading={opening}
        loadingText={t.clientDetail.opening}
      >
        {t.clientDetail.viewSignedCopy}
      </CTAButton>
      {error && (
        <Text fontSize="xs" color="red.500" mt={1}>
          {error}
        </Text>
      )}
    </Box>
  );
}

/** POST portal-archive; resolves to an error message, or null on success. */
async function setArchived(adminPassword: string, id: string, archived: boolean): Promise<string | null> {
  try {
    const res = await fetch('/api/admin/portal-archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminPassword, id, archived }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success ? null : data.error || `Server error (${res.status})`;
  } catch {
    return 'Could not reach the server.';
  }
}

/**
 * Archive, in Settings, for every admin (2026-12-10).
 *
 * Archiving HIDES the booking: it moves to the folded group at the bottom of
 * the Clients list and nothing else changes. Alex's rule, and why this is open
 * to Vero while Delete is not: it can always be undone. Asks first, with what
 * it does and does not do, because "archive" means delete in some apps.
 */
function ArchiveSection({
  portalId,
  archivedAt,
  adminPassword,
  onChanged,
}: {
  portalId: string;
  archivedAt: string | null;
  adminPassword: string;
  onChanged: () => void;
}) {
  const { t } = useAdminLang();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (archived: boolean) => {
    setBusy(true);
    setError('');
    const err = await setArchived(adminPassword, portalId, archived);
    setBusy(false);
    setConfirming(false);
    if (err) setError(err);
    else onChanged();
  };
  return (
    <Section title={t.clientDetail.archive.title} icon={FaEyeSlash}>
      <Text fontSize="sm" color="gray.600" fontWeight="300" mb={4}>
        {archivedAt ? t.clientDetail.archive.archivedBody(longDateOf(archivedAt)) : t.clientDetail.archive.body}
      </Text>
      {archivedAt ? (
        <CTAButton onClick={() => void run(false)} variant="outline" size="sm" icon={FaUndo} isLoading={busy}>
          {t.clientDetail.archive.unarchive}
        </CTAButton>
      ) : (
        <CTAButton onClick={() => setConfirming(true)} variant="outline" size="sm" icon={FaEyeSlash}>
          {t.clientDetail.archive.archive}
        </CTAButton>
      )}
      {error && (
        <Text fontSize="sm" color="red.500" mt={3}>
          {error}
        </Text>
      )}
      <ConfirmDialog
        isOpen={confirming}
        title={t.clientDetail.archive.confirmTitle}
        body={t.clientDetail.archive.confirmBody}
        confirmLabel={t.clientDetail.archive.archive}
        isLoading={busy}
        onConfirm={() => void run(true)}
        onCancel={() => setConfirming(false)}
      />
    </Section>
  );
}

/** Shown on every tab of an archived booking, with the way back. */
function ArchivedBanner({
  portalId,
  archivedAt,
  adminPassword,
  onChanged,
}: {
  portalId: string;
  archivedAt: string;
  adminPassword: string;
  onChanged: () => void;
}) {
  const { t } = useAdminLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Box
      bg="brand.surface"
      border="1px solid"
      borderColor="brand.accentBorder"
      borderRadius="md"
      px={{ base: 4, md: 5 }}
      py={3}
      mb={4}
      data-testid="archived-banner"
    >
      <Stack direction={{ base: 'column', md: 'row' }} spacing={3} align={{ base: 'stretch', md: 'center' }} justify="space-between">
        <HStack spacing={2.5} align="flex-start" minW={0}>
          <Icon as={FaEyeSlash} boxSize={3.5} color="brand.accentText" mt={0.5} flexShrink={0} />
          <Text fontSize="sm" color="gray.700">
            {t.clientDetail.archive.banner(longDateOf(archivedAt))}
          </Text>
        </HStack>
        <Box flexShrink={0}>
          <CTAButton
            onClick={async () => {
              setBusy(true);
              setError('');
              const err = await setArchived(adminPassword, portalId, false);
              setBusy(false);
              if (err) setError(err);
              else onChanged();
            }}
            variant="outline"
            size="sm"
            icon={FaUndo}
            isLoading={busy}
          >
            {t.clientDetail.archive.unarchive}
          </CTAButton>
        </Box>
      </Stack>
      {error && (
        <Text fontSize="sm" color="red.500" mt={2}>
          {error}
        </Text>
      )}
    </Box>
  );
}

/** "December 10, 2026", from an ISO timestamp, in Eastern time. */
function longDateOf(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
}

/**
 * Hard-delete button. Only rendered when the logged-in admin is at
 * 'super' level (separate password). Two-click confirmation so a
 * stray click doesn't nuke the row + payment history + signed
 * contract reference all at once.
 */
function DangerZone({
  portalId,
  adminPassword,
  onDeleted,
}: {
  portalId: string;
  adminPassword: string;
  onDeleted: () => void;
}) {
  const { t } = useAdminLang();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const doDelete = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/portal-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, id: portalId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        onDeleted();
      } else {
        setError(data.error || `${t.clientDetail.serverErrorStatus(res.status)}.`);
      }
    } catch {
      setError(t.common.couldNotReach);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="red.100"
      borderRadius="md"
      px={{ base: 5, md: 7 }}
      py={{ base: 5, md: 6 }}
      mt={2}
    >
      <Text fontSize="xs" fontWeight="500" letterSpacing="0.2em" textTransform="uppercase" color="red.500" mb={4}>
        {t.clientDetail.sectionDangerZone}
      </Text>
      <Text fontSize="sm" color="gray.600" mb={4} fontWeight="300">
        {t.clientDetail.dangerZoneBody}
      </Text>
      {!confirming && (
        /* danger on the ARMING press, not only on the confirm. It was
           variant="outline", pixel for pixel the same button as Waze and
           Resend invite, and only turned red after she had already pressed
           it. The press that starts a destructive flow should look like one.
           icon prop rather than an <Icon> child, which is the other mechanism
           in this file and renders a different glyph size. */
        <CTAButton onClick={() => setConfirming(true)} variant="danger" size="sm" icon={FaTrash}>
          {t.clientDetail.deleteThisPortal}
        </CTAButton>
      )}
      {confirming && (
        // column-reverse on mobile keeps the destructive action visually
        // separate from the safe (Cancel) action, Cancel ends up first
        // in reading order but Confirm sits on top of the tap zone.
        <Stack direction={{ base: 'column-reverse', md: 'row' }} spacing={2}>
          <CTAButton onClick={() => setConfirming(false)} variant="ghost" size="sm">
            {t.common.cancel}
          </CTAButton>
          <CTAButton
            onClick={doDelete}
            variant="danger"
            size="sm"
            isLoading={submitting}
            loadingText={t.clientDetail.deleting}
          >
            {t.clientDetail.confirmDelete}
          </CTAButton>
        </Stack>
      )}
      {error && (
        <Text fontSize="sm" color="red.500" mt={3}>
          {error}
        </Text>
      )}
    </Box>
  );
}

export default AdminClientDetail;
