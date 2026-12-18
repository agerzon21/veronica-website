import { Box, Flex, Icon, Input, Modal, ModalContent, ModalOverlay, Text } from '@chakra-ui/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LineMessages, LinePlus, LineSearch, LineUser } from '../icons/adminLine';
import { useAdminLang } from '../i18n/admin';
import { allowed, BUSINESS_TABS, MAIN_TABS, SETUP_TABS, WEBSITE_TABS, type DashTab } from './adminTabs';
import { relativeDay, type AdminPortalSummary } from './adminClients';
import type { ConversationSummary } from './AdminMessages';

/**
 * Quick find (2026-12-17): one box that reaches any page, client or
 * conversation. ⌘K (Ctrl+K on Windows) opens it from anywhere in the admin, as
 * does Find in the side menu and in More on a phone. Typing narrows all three
 * lists at once; arrows move, Enter opens.
 *
 * Conversations are fetched when the box opens rather than handed down: the
 * admin stops refreshing its own copy while Messages is open, and it has none
 * at all if Messages is where the visit began.
 */

type Hit =
  | { kind: 'tab'; id: DashTab; label: string; icon: React.ElementType }
  | { kind: 'new'; label: string }
  | { kind: 'client'; id: string; label: string; detail: string }
  | { kind: 'conversation'; id: string; label: string; detail: string };

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isSuper: boolean;
  password: string;
  portals: AdminPortalSummary[];
  onTab: (id: DashTab) => void;
  onNew: () => void;
  onClient: (id: string) => void;
  onConversation: (id: string) => void;
}

/** Folds case and accents, so "ольга" finds "Ольга" and "zoe" finds "Zoë". */
const fold = (s: string) => s.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function AdminQuickFind({ isOpen, onClose, isSuper, password, portals, onTab, onNew, onClient, onConversation }: Props) {
  const { t } = useAdminLang();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [threads, setThreads] = useState<ConversationSummary[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQ('');
    setAt(0);
    let gone = false;
    fetch('/api/admin/messages-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!gone && d?.success && Array.isArray(d.conversations)) setThreads(d.conversations);
      })
      .catch(() => {
        // Pages and clients still work without the conversations.
      });
    return () => {
      gone = true;
    };
  }, [isOpen, password]);

  const groups = useMemo(() => {
    const words = fold(q.trim()).split(/\s+/).filter(Boolean);
    const match = (...fields: (string | null | undefined)[]) => {
      const hay = fold(fields.filter(Boolean).join(' '));
      return words.every((w) => hay.includes(w));
    };
    const tabs = [...MAIN_TABS, ...WEBSITE_TABS, ...allowed(BUSINESS_TABS, isSuper), ...allowed(SETUP_TABS, isSuper)];
    const pageHits: Hit[] = [
      { kind: 'new', label: t.nav.findNew } as Hit,
      ...tabs.map((tab): Hit => ({
        kind: 'tab',
        id: tab.id,
        icon: tab.icon,
        label: tab.id === 'users' && !isSuper ? t.users.selfTabTitle : t.nav[tab.id],
      })),
    ].filter((h) => match(h.label, h.kind === 'tab' ? h.id : 'new'));

    // Soonest session first; with nothing typed, the next few coming up.
    const now = Date.now();
    const clientHits: Hit[] = portals
      .filter((p) => !p.archived_at || words.length > 0)
      .filter((p) => match(p.client_display_name, p.client_email, p.session_type))
      .sort((a, b) => {
        const da = a.event_date ? Math.abs(new Date(a.event_date).getTime() - now) : Infinity;
        const db = b.event_date ? Math.abs(new Date(b.event_date).getTime() - now) : Infinity;
        return da - db;
      })
      .slice(0, words.length ? 8 : 4)
      .map((p) => ({
        kind: 'client' as const,
        id: p.id,
        label: p.client_display_name || p.client_email || '?',
        detail: [p.session_type, relativeDay(p.event_date, t.clients.when)].filter(Boolean).join(', '),
      }));

    const conversationHits: Hit[] = threads
      .filter((c) => !c.is_promotional)
      .filter((c) => match(c.contact_name, c.contact_handle, c.linked_client_display_name, c.external_user_id, c.last_message_preview))
      .slice(0, words.length ? 8 : 4)
      .map((c) => ({
        kind: 'conversation' as const,
        id: c.id,
        label: c.contact_name || c.linked_client_display_name || c.contact_handle || c.external_user_id,
        detail: (c.last_message_preview ?? '').replace(/\s+/g, ' ').slice(0, 90),
      }));

    // With nothing typed the pages come last: Vero opens this to find a person.
    const out = [
      { title: t.nav.findClients, hits: clientHits },
      { title: t.nav.findConversations, hits: conversationHits },
      { title: t.nav.findPages, hits: pageHits },
    ];
    return out.filter((g) => g.hits.length > 0);
  }, [q, portals, threads, isSuper, t]);

  const flat = groups.flatMap((g) => g.hits);
  const pick = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    if (h.kind === 'tab') onTab(h.id);
    else if (h.kind === 'new') onNew();
    else if (h.kind === 'client') onClient(h.id);
    else onConversation(h.id);
  };

  useEffect(() => {
    setAt(0);
  }, [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  let i = -1;
  return (
    <Modal isOpen={isOpen} onClose={onClose} initialFocusRef={input} size="xl" scrollBehavior="inside" motionPreset="slideInBottom">
      <ModalOverlay bg="rgba(28, 25, 22, 0.35)" backdropFilter="none" />
      <ModalContent
        data-testid="quick-find"
        mt={{ base: 'calc(env(safe-area-inset-top) + 12px)', md: '12vh' }}
        mx={3}
        borderRadius="22px"
        overflow="hidden"
        bg="white"
        boxShadow="0 30px 80px -20px rgba(28, 25, 22, 0.45)"
      >
        <Flex align="center" gap={3} px={5} h="64px" borderBottom="1px solid" borderColor="gray.100">
          <Icon as={LineSearch} boxSize="20px" color="brand.accentText" flexShrink={0} />
          <Input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setAt((n) => Math.min(flat.length - 1, n + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setAt((n) => Math.max(0, n - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(flat[at]);
              }
            }}
            placeholder={t.nav.findPlaceholder}
            aria-label={t.nav.find}
            variant="unstyled"
            fontSize="1.0625rem"
            autoComplete="off"
            data-testid="quick-find-input"
          />
          <Box
            as="kbd"
            display={{ base: 'none', md: 'block' }}
            fontFamily="body"
            fontSize="0.75rem"
            color="gray.500"
            border="1px solid"
            borderColor="gray.200"
            borderRadius="6px"
            px={1.5}
            py={0.5}
          >
            Esc
          </Box>
        </Flex>
        <Box ref={list} maxH={{ base: '60dvh', md: '56vh' }} overflowY="auto" py={2} role="listbox" aria-label={t.nav.find}>
          {flat.length === 0 && (
            <Text px={5} py={6} color="gray.500" textAlign="center">
              {t.nav.findNone(q.trim())}
            </Text>
          )}
          {groups.map((g) => (
            <Box key={g.title} mb={1}>
              <Text px={5} pt={2.5} pb={1} fontSize="0.75rem" color="gray.500">
                {g.title}
              </Text>
              {g.hits.map((h) => {
                i += 1;
                const n = i;
                const on = n === at;
                const icon = h.kind === 'tab' ? h.icon : h.kind === 'new' ? LinePlus : h.kind === 'client' ? LineUser : LineMessages;
                return (
                  <Flex
                    key={`${h.kind}-${'id' in h ? h.id : 'new'}`}
                    as="button"
                    type="button"
                    role="option"
                    aria-selected={on}
                    data-i={n}
                    onMouseMove={() => setAt(n)}
                    onClick={() => pick(h)}
                    w="calc(100% - 16px)"
                    mx={2}
                    px={3}
                    py={2.5}
                    gap={3}
                    align="center"
                    textAlign="left"
                    borderRadius="12px"
                    bg={on ? 'admin.tint' : 'transparent'}
                    sx={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    <Flex boxSize="34px" flexShrink={0} borderRadius="10px" align="center" justify="center" bg={on ? 'white' : 'gray.50'}>
                      <Icon as={icon} boxSize="18px" color="brand.accentText" />
                    </Flex>
                    <Box minW={0} flex={1}>
                      <Text fontSize="0.9375rem" color="gray.800" noOfLines={1}>
                        {h.label}
                      </Text>
                      {'detail' in h && h.detail && (
                        <Text fontSize="0.8125rem" color="gray.500" noOfLines={1}>
                          {h.detail}
                        </Text>
                      )}
                    </Box>
                  </Flex>
                );
              })}
            </Box>
          ))}
        </Box>
        <Text display={{ base: 'none', md: 'block' }} px={5} py={2.5} fontSize="0.75rem" color="gray.400" borderTop="1px solid" borderColor="gray.100">
          {t.nav.findHint}
        </Text>
      </ModalContent>
    </Modal>
  );
}
