import {
  LineAnalytics, LineAssistant, LineCalendar, LineClients, LineClock, LineDrone, LineGallery, LineJournal,
  LineBell, LineKey, LineLeads, LineMessages, LineMoney, LinePlug, LineReviews, LineTax, LineToday, LineWeddings,
} from '../icons/adminLine';

/** Every page of the admin, and where each one sits in the menus. */
export type DashTab =
  | 'today' | 'messages' | 'clients' | 'calendar' | 'assistant'
  | 'gallery' | 'journal' | 'reviews' | 'weddings'
  | 'money' | 'analytics' | 'leads' | 'tax'
  | 'drone' | 'integrations' | 'crons' | 'users' | 'notifications';

export interface TabDef {
  id: DashTab;
  icon: React.ElementType;
  /**
   * Alex's only. Leads is one of them because it repeats what Vero already
   * does in Messages: every submission lands there as a conversation.
   */
  superOnly?: boolean;
}

/** The daily pages, in the order of a day. On a phone the first four are the bar. */
export const MAIN_TABS: TabDef[] = [
  { id: 'today', icon: LineToday },
  { id: 'messages', icon: LineMessages },
  { id: 'clients', icon: LineClients },
  { id: 'calendar', icon: LineCalendar },
  { id: 'assistant', icon: LineAssistant },
];
export const PHONE_BAR = 4;

export const WEBSITE_TABS: TabDef[] = [
  { id: 'gallery', icon: LineGallery },
  { id: 'journal', icon: LineJournal },
  { id: 'reviews', icon: LineReviews },
  { id: 'weddings', icon: LineWeddings },
];

export const BUSINESS_TABS: TabDef[] = [
  // Both levels, first in the group. Not in MAIN_TABS: those are the daily
  // pages and the first four are the phone bar, which has no room; this
  // month's made, spent and left are already on Today, one tap from here.
  { id: 'money', icon: LineMoney },
  { id: 'analytics', icon: LineAnalytics },
  { id: 'leads', icon: LineLeads, superOnly: true },
  { id: 'tax', icon: LineTax, superOnly: true },
];

export const SETUP_TABS: TabDef[] = [
  // Both levels: each person turns notifications on for their own devices.
  { id: 'notifications', icon: LineBell },
  { id: 'drone', icon: LineDrone },
  { id: 'integrations', icon: LinePlug, superOnly: true },
  { id: 'crons', icon: LineClock, superOnly: true },
  // Vero sees her own password page here, under its own name.
  { id: 'users', icon: LineKey },
];

export const allowed = (tabs: TabDef[], isSuper: boolean) => tabs.filter((t) => isSuper || !t.superOnly);
