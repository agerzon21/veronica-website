import { useState } from 'react';
import { followUpPrompt, followUpState } from '../data/follow-up';
import {
  actionOf, balanceOf, depositOf, eventDayUtc, formatMoney, longEventDate, standingInWords,
  type ActionReason, type AdminPortalSummary,
} from './adminClients';

/**
 * Everything waiting on Vero, for the Today page and its count in the menu.
 * A booking she wrote to in the last few days is left out (a reminder every
 * day is pestering); one she wrote to today stays, ticked, so the list shows
 * the day's work getting done. Undelivered photos are hers to do whenever the
 * client was last written to, so those always show.
 */
export interface TodoItem {
  portal: AdminPortalSummary;
  reason: ActionReason;
  rank: number;
  done: boolean;
}

export function todoItems(portals: AdminPortalSummary[]): TodoItem[] {
  return portals
    .flatMap((portal): TodoItem[] => {
      const action = actionOf(portal);
      if (!action) return [];
      const state = action.reason === 'deliver' ? 'due' : followUpState(portal.last_contact_at);
      return state === 'recent' ? [] : [{ portal, reason: action.reason, rank: action.rank, done: state === 'today' }];
    })
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return (eventDayUtc(a.portal.event_date) ?? Infinity) - (eventDayUtc(b.portal.event_date) ?? Infinity);
    });
}

/** The amount a reminder is about: the balance, or the deposit. */
export const todoAmount = (p: AdminPortalSummary, reason: ActionReason): string | null =>
  reason === 'balance' ? formatMoney(balanceOf(p) ?? 0) : depositOf(p).amount > 0 ? formatMoney(depositOf(p).amount) : null;

/**
 * Opens the client's thread with the Assistant asked for a draft. Nothing is
 * sent from here: Vero reads the draft in Messages and sends it herself.
 */
export function useFollowUp(
  portals: AdminPortalSummary[],
  onFollowUp: (portalId: string, prompt: string) => Promise<void> | void,
) {
  const [busy, setBusy] = useState<string | null>(null);
  const start = async (p: AdminPortalSummary, reason: Exclude<ActionReason, 'deliver'>) => {
    setBusy(p.id);
    try {
      await onFollowUp(
        p.id,
        followUpPrompt({
          name: p.client_display_name || p.client_email || 'this client',
          reason,
          amount: todoAmount(p, reason),
          eventDate: longEventDate(p.event_date),
          invitePending: p.pending_invite,
          // The client's other bookings, so a two-session couple is never
          // asked about the one that is already done.
          session: p.session_type,
          others: portals
            .filter((o) => o.id !== p.id && o.mode === 'full' && o.client_email && p.client_email && o.client_email.toLowerCase() === p.client_email.toLowerCase())
            .map((o) => ({ session: o.session_type || 'session', date: longEventDate(o.event_date), status: standingInWords(o) })),
        }),
      );
    } finally {
      setBusy(null);
    }
  };
  return { busy, start };
}
