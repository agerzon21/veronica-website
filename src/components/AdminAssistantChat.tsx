import { LinePlus, LineTrash } from '../icons/adminLine';
import {
  Box, Button, Flex, Text, HStack, VStack, Textarea, Icon, Spinner, IconButton,
  Menu, MenuButton, MenuList, MenuItem, MenuDivider,
  useToast, Stack,
} from '@chakra-ui/react';
import { useEffect, useRef, useState, useCallback } from 'react';
import FaCheck from '../icons/fa/FaCheck';
import FaChevronDown from '../icons/fa/FaChevronDown';
import FaLanguage from '../icons/fa/FaLanguage';
import FaPaperPlane from '../icons/fa/FaPaperPlane';
import FaRedo from '../icons/fa/FaRedo';
import FaRegLightbulb from '../icons/fa/FaRegLightbulb';
import CTAButton from './ui/CTAButton';
import { ASSISTANT_HANDOFF_KEY } from './AdminMessages';
import { loadDraft, saveDraft, clearDraft, sweepDrafts } from './draftStore';
import { translationTargetFor } from './translationDirection';
import VoiceInput, { useDictationInto } from './ui/VoiceInput';
import { hasHardwareKeyboard } from '../utils/hardwareKeyboard';
import { useAdminLang, type AdminLang } from '../i18n/admin';
import AdminIconButton from './ui/AdminIconButton';

/**
 * "Chat" panel of the Assistant tab.
 *
 * Vero talks to her AI business assistant in Russian by default; the
 * language toggle in the parent tab flips this to English so admins
 * helping her can chat in their own language. The assistant:
 *   - always knows what's in ai_context (loaded server-side each turn
 *     into the system prompt, no history-scrolling required)
 *   - can look up + modify that knowledge base via tool calls
 *   - answers in the current UI language but stores English underneath
 *     for the customer-facing AI reply engine
 *
 * When a tool call writes to the DB, a golden toast pops corner-right
 * summarizing what changed in the current UI language so the user
 * sees the effect without leaving the chat.
 *
 * Voice input: press-and-hold the mic button, speak in the current
 * language, release; the transcript populates the composer. Uses the
 * browser's built-in SpeechRecognition (Chrome/Safari), no external
 * service. Recognition lang switches with the UI toggle.
 *
 * Chat history is intentionally NOT retranslated when the language
 * flips, previous turns stay in whatever language they were written
 * in. Only NEW turns switch. Keeps things honest about what actually
 * happened + avoids a wonky retranslation UX.
 */

interface Props {
  adminPassword: string;
  /**
   * Rendered inside the Messages refine panel rather than as its own tab.
   * The standalone sizing (78vh tall, 900px wide, centred) is right for a
   * full page and wrong for a 420px column, so embedded mode just fills
   * whatever box it is given.
   */
  embedded?: boolean;
  /**
   * Which conversation this panel is refining. Scopes the unsent-text draft,
   * so switching threads and coming back restores the right one.
   */
  conversationId?: string | null;
  /**
   * A prompt to drop into the composer, e.g. "improve this draft".
   *
   * Delivered as a prop rather than read from sessionStorage on mount, because
   * the chat is no longer mounted at the moment the request is made: the panel
   * now opens on the Reply tab, which mounts this component hidden, so by the
   * time "Improve with assistant" is pressed there is no mount left to hook.
   * `token` changes on every request so pressing it twice re-seeds.
   */
  seed?: { text: string; token: number; submit?: boolean } | null;
  /**
   * Fired when the assistant sends the reply itself, via its `send_reply`
   * tool, rather than Vero sending from the draft card. Same end state, the
   * message is out the door, so the refine session should end either way.
   */
  onReplySent?: () => void;
  /**
   * Fired when the assistant replaced the pending draft via update_draft, so
   * the thread can reload and the Reply tab stops showing the stale original.
   */
  onDraftUpdated?: () => void;
  /**
   * The assistant wrote a booking detail against THIS conversation.
   *
   * Without this the write was invisible: record_client_facts updated the
   * row and the panel carried on rendering the conversation it fetched when
   * the thread was opened, so the summary kept showing the value she had
   * just corrected and the only way to see the new one was to click away and
   * back. She reported it as "why isn't the summary changing", which is
   * exactly what it looked like.
   */
  onClientFactsRecorded?: () => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  // Client-only marker so the "thinking" placeholder disappears
  // cleanly when the real reply lands.
  pending?: boolean;
}

interface DbWrite {
  type: 'created' | 'updated' | 'deleted';
  category: string;
  label: string;
  // The summary the server produced in whatever language the chat
  // was running in when it was made. New backend field name; the
  // old `content_ru` name is kept as a fallback for old rows.
  content_summary?: string;
  content_ru?: string;
}

interface Strings {
  translateOn: string;
  translateOff: string;
  translatingTurn: string;
  headerHint: string;
  newConversation: string;
  resetConfirm: string;
  resetFailed: string;
  placeholder: string;
  send: string;
  micRecordAria: string;
  micStopAria: string;
  micRecordingHint: string;
  loadingEmpty: string;
  emptyTitle: string;
  emptyDescription: string;
  suggestedPrompts: string[];
  quickActionsLabel: string;
  quickActions: Array<{ label: string; prompt: string }>;
  toastLabels: { created: string; updated: string; deleted: string };
  draftToastLabel: string;
  errorReply: (detail: string) => string;
  /** Shown when a turn claimed to save a booking detail and saved nothing. */
  nothingRecorded: string;
  serverUnreachable: string;
  serverError: string;
  looping: string;
}

/** Whether the refine panel shows a translation under each assistant turn. */
const TRANSLATE_KEY = 'vero_refine_translate';

const STRINGS: Record<AdminLang, Strings> = {
  ru: {
    translateOn: 'Показывать перевод',
    translateOff: 'Скрыть перевод',
    translatingTurn: 'Перевожу…',
    headerHint: 'Разговор с личным ассистентом. Пиши по-русски.',
    newConversation: 'Новый разговор',
    resetConfirm: 'Стереть весь текущий разговор?',
    resetFailed: 'Не удалось стереть',
    placeholder: 'Напиши сообщение… (например: «Что ты знаешь о моих ценах?»)',
    send: 'Отправить',
    micRecordAria: 'Записать голос',
    micStopAria: 'Остановить запись',
    micRecordingHint: '🎙 Говори… отпусти кнопку, когда закончишь',
    loadingEmpty: '',
    emptyTitle: 'Твой личный ассистент готов',
    emptyDescription:
      'Спрашивай о ценах, стиле, услугах, ответах клиентам, что знаешь, чего не знаешь, что добавить. Всё, что мы обсудим, ассистент запомнит.',
    suggestedPrompts: [
      'Что ты знаешь о моих ценах?',
      'Расскажи, какой у меня стиль общения с клиентами',
      'Добавь новую услугу: семейная фотосессия в студии за $400',
      'Ответы AI слишком формальные, сделай их теплее',
    ],
    quickActionsLabel: 'С чем помочь?',
    quickActions: [
      {
        label: 'Помоги ответить клиенту',
        prompt: 'Помоги мне ответить на одно из моих сообщений. Покажи последние несколько диалогов, и я выберу.',
      },
      {
        label: 'Что ждёт моего ответа?',
        prompt: 'Какие диалоги ждут моего ответа прямо сейчас? Покажи коротко, что там происходит.',
      },
      {
        label: 'Вопрос по админке или сайту',
        prompt: 'У меня вопрос по админ-панели: ',
      },
      {
        label: 'Изменить, как AI отвечает клиентам',
        prompt: 'Хочу поменять то, как AI отвечает клиентам. Вот что мне не нравится: ',
      },
      {
        label: 'Добавить или обновить информацию',
        prompt: 'Запиши, пожалуйста: ',
      },
    ],
    toastLabels: { created: 'Записал', updated: 'Обновил', deleted: 'Удалил' },
    draftToastLabel: 'Черновик обновлён, вкладка «Ответ»',
    errorReply: (detail) => `(Что-то пошло не так: ${detail})`,
    nothingRecorded: '(В карточку этого клиента ничего не записано.)',
    serverUnreachable: '(Не удалось связаться с сервером.)',
    serverError: 'ошибка сервера',
    looping: '(Ассистент продолжал вызывать инструменты без ответа. Попробуй перефразировать.)',
  },
  en: {
    translateOn: 'Show translation',
    translateOff: 'Hide translation',
    translatingTurn: 'Translating…',
    headerHint: 'Chatting with your personal assistant. Write in English.',
    newConversation: 'New conversation',
    resetConfirm: 'Erase the entire current conversation?',
    resetFailed: 'Could not reset',
    placeholder: 'Type a message… (e.g. "What do you know about my pricing?")',
    send: 'Send',
    micRecordAria: 'Record voice',
    micStopAria: 'Stop recording',
    micRecordingHint: '🎙 Speaking… release when done',
    loadingEmpty: '',
    emptyTitle: 'Your personal assistant is ready',
    emptyDescription:
      'Ask about pricing, style, services, client replies, what you know, what you don\'t, what to add. Anything we discuss, the assistant will remember.',
    suggestedPrompts: [
      'What do you know about my pricing?',
      'Tell me about my client communication style',
      'Add a new service: family studio session for $400',
      'The AI replies feel too formal, make them warmer',
    ],
    quickActionsLabel: 'What do you need?',
    quickActions: [
      {
        label: 'Help me reply to a customer',
        prompt: 'Help me reply to one of my conversations. Show me the last few and I\'ll pick one.',
      },
      {
        label: "What's waiting on me?",
        prompt: 'Which conversations are waiting on my reply right now? Give me a short rundown.',
      },
      {
        label: 'Question about the panel or site',
        prompt: 'I have a question about the admin panel: ',
      },
      {
        label: 'Change how the AI replies',
        prompt: "I want to change how the AI replies to customers. Here's what I don't like: ",
      },
      {
        label: 'Add or update something you know',
        prompt: 'Please make a note of this: ',
      },
    ],
    toastLabels: { created: 'Saved', updated: 'Updated', deleted: 'Deleted' },
    draftToastLabel: 'Draft updated, see the Reply tab',
    errorReply: (detail) => `(Something went wrong: ${detail})`,
    // No worked example. This line shows up whenever the model claims a save
    // it did not make, which is often, and a sample price repeated down the
    // column reads as the panel malfunctioning rather than as help.
    nothingRecorded: '(Nothing was saved against this client.)',
    serverUnreachable: '(Could not reach the server.)',
    serverError: 'server error',
    looping: '(The assistant kept calling tools without giving a final answer. Try rephrasing.)',
  },
};

const AdminAssistantChat = ({ adminPassword, embedded = false, conversationId = null, seed = null, onReplySent, onDraftUpdated, onClientFactsRecorded }: Props) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // A conversation can hand a question over, "this draft isn't right,
  // help me fix it", by parking a prompt in sessionStorage and switching
  // tabs. Read once on mount and clear, so it can't reappear later.
  // Prefills rather than sends: the prompt ends mid-sentence on purpose,
  // waiting for Vero to say what she'd change.
  const draftScope = conversationId ?? 'general';
  const [input, setInput] = useState(() => loadDraft('assistant', draftScope));

  // The parked handoff prompt is consumed in an effect, not in the useState
  // initializer above. StrictMode double-invokes initializers: the first call
  // read the key and removed it, and the second call, whose return value React
  // actually keeps, found nothing, so the prompt silently vanished. An effect
  // runs after the state is settled, and a StrictMode re-run finds the key
  // already gone and no-ops.
  //
  // A fresh handoff is an explicit "refine THIS draft" and outranks whatever
  // was left in the composer, which is what makes a second Improve press reset
  // rather than restore stale text.
  useEffect(() => {
    let parked: string | null = null;
    try {
      parked = sessionStorage.getItem(ASSISTANT_HANDOFF_KEY);
      if (parked) sessionStorage.removeItem(ASSISTANT_HANDOFF_KEY);
    } catch {
      return;
    }
    // Still consumed unconditionally on mount, even though the in-panel path
    // uses the `seed` prop now: the standalone Assistant tab is still reached
    // by parking a prompt and navigating, and an unread key would otherwise
    // surface later in an unrelated conversation.
    if (parked) setInput(parked);
  }, []);

  // A fresh request outranks whatever is in the composer, which is what makes
  // pressing Improve a second time start from the new draft rather than
  // restoring stale text.
  const seedToken = seed?.token ?? null;
  useEffect(() => {
    if (seedToken === null || !seed?.text) return;
    // A request to submit goes straight in (below); it never sits in the box.
    if (seed.submit) return;
    setInput(seed.text);
    // Keyed on the token so the same prompt can be re-seeded deliberately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedToken]);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  /**
   * A seed that asks to be SUBMITTED (Send follow-up, 2026-10-26) goes as soon
   * as the history has loaded, so its turn is not overwritten by the history
   * arriving after it. Once per token. It only ever asks for a draft: the send
   * gate reads the request's own "do not send it yet" and refuses a send.
   */
  const submittedSeedRef = useRef<number | null>(null);

  /**
   * The chat stays mounted across conversation switches, and the composer
   * used to load its text once, at mount. Switching Daria → Lorraine kept
   * Daria's half-typed prompt on screen, and the save effect below, which
   * was keyed on the scope too, then wrote Daria's text into LORRAINE's
   * saved slot, making the leak permanent. Each conversation's composer is
   * its own pocket: on a switch, what was typed is parked under the scope
   * it was typed in, and the new scope's own parked text (or nothing)
   * replaces it.
   */
  const inputRef = useRef(input);
  inputRef.current = input;
  const prevScopeRef = useRef(draftScope);
  useEffect(() => {
    if (prevScopeRef.current === draftScope) return;
    saveDraft('assistant', prevScopeRef.current, inputRef.current);
    prevScopeRef.current = draftScope;
    setInput(loadDraft('assistant', draftScope));
  }, [draftScope]);

  // Debounced so typing does not hit localStorage on every keystroke. Keyed
  // on the text alone and reading the scope from the ref above, so a scope
  // switch can never pair old text with the new conversation's slot.
  useEffect(() => {
    const id = window.setTimeout(
      () => saveDraft('assistant', prevScopeRef.current, input),
      400,
    );
    return () => window.clearTimeout(id);
  }, [input]);

  // A pull-to-refresh does not reliably fire `beforeunload` on iOS Safari,
  // which is exactly how this was lost. `pagehide` and `visibilitychange` do.
  useEffect(() => {
    const flush = () => saveDraft('assistant', prevScopeRef.current, inputRef.current);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [draftScope]);

  useEffect(() => {
    sweepDrafts();
  }, []);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // The pagehide listener is registered once; without this it would flush
  // whatever `input` was when it was registered.

  const toast = useToast();

  // Indexed by the GLOBAL admin language. It used to be indexed by a separate
  // `vero_assistant_lang` key that defaulted to 'ru' and could only be changed
  // from a toggle on the Assistant tab, so every string here stayed Russian for
  // an English admin who had never visited that tab.
  const { lang } = useAdminLang();
  const t = STRINGS[lang];

  // Vero reads Russian; the drafts are written in the CUSTOMER's language,
  // usually English. She cannot improve a reply she cannot read, and asking
  // her to hit Translate on every revision would be a click per version. So
  // inside the refine panel each assistant turn carries its translation
  // underneath, and she sees both the version that will be sent and what it
  // says. Off by default in English, and switchable either way, because for
  // an English-speaking admin it is pure noise.
  const [showTranslations, setShowTranslations] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(TRANSLATE_KEY);
      if (stored !== null) return stored === '1';
    } catch {
      /* private browsing */
    }
    return embedded;
  });
  const [translations, setTranslations] = useState<Record<number, string>>({});
  /**
   * The customer-facing draft a turn produced, by turn index.
   *
   * This is the whole point of the rewrite. The assistant answers Vero in HER
   * language and writes the draft inside that same message in the CUSTOMER's
   * language, so every drafting turn is mixed. The panel used to translate the
   * WHOLE turn, with a target derived from the text rather than from her
   * setting, so running the panel in English produced an English answer
   * rendered back into Russian: a translation of something she could already
   * read, of text she was never going to send. Only the draft needs
   * translating, and only when it is not already in her language.
   */
  const [draftTexts, setDraftTexts] = useState<Record<number, string>>({});
  // Indices already translated or in flight. A ref, not state, so the effect
  // below can consult it without listing it as a dependency.
  const translatedTurns = useRef<Set<number>>(new Set());
  const [translatingTurn, setTranslatingTurn] = useState<number | null>(null);

  // One routine, used by both the automatic pass and the per-turn button, so
  // they cannot drift apart. `force` skips the already-claimed check because a
  // manual press is an explicit retry.
  const translateTurn = useCallback(
    async (i: number, text: string, force = false) => {
      if (!force && translatedTurns.current.has(i)) return;
      translatedTurns.current.add(i);
      if (force) setTranslatingTurn(i);
      try {
        const res = await fetch('/api/admin/messages-translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // INTO the panel language. What is being translated is a draft
          // written for the customer, and the reader is whoever is running the
          // panel, so her setting is exactly the right target. Callers skip
          // this entirely when the draft is already in that language.
          body: JSON.stringify({ password: adminPassword, text, targetLang: lang }),
        });
        const data = await res.json();
        if (res.ok && data.success && typeof data.translated === 'string') {
          setTranslations((prev) => ({ ...prev, [i]: data.translated }));
        } else {
          translatedTurns.current.delete(i);
        }
      } catch {
        translatedTurns.current.delete(i);
      } finally {
        if (force) setTranslatingTurn(null);
      }
    },
    [adminPassword, lang],
  );

  const toggleTranslations = () => {
    setShowTranslations((v) => {
      const next = !v;
      try {
        localStorage.setItem(TRANSLATE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Translate the DRAFTS a turn produced, never the turn itself.
  //
  // A draft is skipped when it is already in the panel language, which is the
  // common case for an English-speaking admin and was previously the source of
  // an English answer being shown back in Russian. translationTargetFor names
  // the language a piece of text should be translated INTO, so when it already
  // names the panel language, the text is in the OTHER one and is worth
  // translating.
  useEffect(() => {
    if (!showTranslations) return;
    (async () => {
      for (const [idxKey, draft] of Object.entries(draftTexts)) {
        const i = Number(idxKey);
        if (!draft.trim()) continue;
        if (translationTargetFor(draft) !== lang) continue;
        await translateTurn(i, draft);
      }
    })();
    // `translations` is deliberately NOT a dependency: this effect sets it, so
    // listing it would re-run the loop on every success and abandon the
    // in-flight fetch, costing several duplicate paid calls per turn. The
    // already-done set lives in a ref so it can be read here without
    // retriggering.
  }, [draftTexts, showTranslations, lang, translateTurn]);


  // Load persisted history on mount so returning to the tab feels
  // continuous. The server returns just the user + assistant text
  // turns (tool calls / tool responses are stripped for display).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/assistant-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword, action: 'history', conversationId }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.success) {
          setMessages(data.messages ?? []);
        }
      } catch {
        // Silent, the empty state UI handles "no messages yet."
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // conversationId is a dependency now that transcripts are per-conversation:
    // without it, opening the panel on a second thread would keep showing the
    // first thread's history. Translations are keyed by array index, so they
    // have to be dropped with it or they would caption the wrong turns.
  }, [adminPassword, conversationId]);

  useEffect(() => {
    setMessages([]);
    setTranslations({});
    translatedTurns.current.clear();
    setLoading(true);
  }, [conversationId]);

  // Chat scroll behavior, the first render after history loads
  // should be scrolled to the TOP of whatever exists (so Vero sees
  // the greeting / suggested prompts / start of the conversation
  // instead of the tail end). After that, every new message /
  // pending indicator scrolls to the BOTTOM the way a chat should.
  const initialScrollDoneRef = useRef(false);
  useEffect(() => {
    if (!scrollRef.current) return;
    if (!initialScrollDoneRef.current) {
      // Land on the NEWEST message, not the oldest.
      //
      // This used to pin to the top on first load, on the theory that
      // seeing old context tells you there's history to scroll through.
      // In practice it means every visit to the tab opens on a
      // conversation from days ago and you have to scroll to find where
      // you left off. Chats open at the bottom; that's the convention
      // for a reason.
      if (!loading) initialScrollDoneRef.current = true;
    }
    // Nothing to land on in an empty chat: it opens on its own first line.
    if (messages.length > 0) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, sending, loading]);

  const showAchievementToast = useCallback(
    (write: DbWrite) => {
      const meta = TOAST_META[write.type];
      // A draft update says where to look, since the panel may be showing a
      // different tab. Knowledge writes keep the plain saved/updated wording.
      const isDraft = write.category === 'draft';
      const label = isDraft ? t.draftToastLabel : t.toastLabels[write.type];
      // Old server rows sent `content_ru`; new ones send
      // `content_summary`. Accept either.
      const summary = write.content_summary ?? write.content_ru ?? write.label;
      toast({
        duration: 3200,
        position: 'bottom-right',
        // THE LOCKUP. Chakra gives every toast pointer-events: auto and parks
        // it at the bottom-right corner, which in this panel is exactly where
        // the assistant's composer sits. The toast lands under the cursor that
        // just pressed Send, so two things happen at once: clicks hit the toast
        // instead of the textarea, and a hovered toast never runs its dismiss
        // timer, so it sits there forever. Three or four replies in, the panel
        // is papered over with cream-on-cream cards that look like nothing at
        // all, and the only way out is a page refresh. That is the bug Vero
        // reported as "the entire screen becomes unclickable".
        //
        // Nothing in the card is interactive, so it has no business taking a
        // click. containerStyle is spread after Chakra's own pointerEvents, so
        // this wins. Measured with scratchpad/r4/repro-assistant-lockup.mjs,
        // which drives the real panel and asks elementFromPoint what a click on
        // the composer would actually hit.
        containerStyle: { pointerEvents: 'none' },
        render: () => (
          <Box
            bg="linear-gradient(135deg, #fdf9f0 0%, #f5efe4 100%)"
            border="1px solid"
            borderColor="brand.accent"
            borderRadius="md"
            px={4}
            py={3}
            boxShadow="0 8px 24px -8px rgba(201, 169, 110, 0.5)"
            minW="280px"
            maxW="400px"
          >
            <HStack spacing={3} align="flex-start">
              <Flex
                w="32px"
                h="32px"
                borderRadius="full"
                bg="brand.accent"
                color="white"
                align="center"
                justify="center"
                flexShrink={0}
              >
                <Icon as={meta.icon} boxSize={3.5} />
              </Flex>
              <VStack align="flex-start" spacing={0.5} flex={1} minW={0}>
                <Text textStyle="fieldLabel"
                  color="brand.accentText"
                >
                  {label}
                </Text>
                <Text fontSize="sm" color="gray.800" fontWeight="400" lineHeight="1.4">
                  {summary}
                </Text>
                {!isDraft && (
                  <Text fontSize="2xs" color="gray.500" fontWeight="400">
                    {write.category} · {write.label}
                  </Text>
                )}
              </VStack>
            </HStack>
          </Box>
        ),
      });
    },
    [toast, t.toastLabels, t.draftToastLabel],
  );

  /** `text` sends that instead of the composer: a request handed in by a button, not typed. */
  const handleSend = async (override?: string) => {
    const text = (typeof override === 'string' ? override : input).trim();
    if (!text || sending) return;
    setSending(true);
    setInput('');
    clearDraft('assistant', draftScope);
    // Where this send's turns will land, captured before the optimistic
    // append. Used further down to file the draft against the turn that
    // carried it. Safe because `sending` serialises sends.
    const optimisticBase = messages.length;
    // Optimistically show the user's turn + a pending assistant turn
    // so the UI doesn't sit blank while OpenAI is thinking.
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text },
      { role: 'assistant', content: '', pending: true },
    ]);

    try {
      const res = await fetch('/api/admin/assistant-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: adminPassword,
          action: 'send',
          conversationId,
          message: text,
          // Sent every turn so the server prompt matches whatever
          // language the toggle is on at send time. Language changes
          // mid-thread flip the NEXT reply, not old ones.
          language: lang,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // Built OUT HERE, not inside the updater. It depends only on the
        // response, and React does not promise to run an updater synchronously,
        // so reading a count assigned inside one gave the value from before the
        // send. The draft index below depends on this length.
        //
        // Splice in EVERY assistant turn this send produced, not just the last
        // one. A turn that carries a tool call usually carries prose too, the
        // rewritten draft typically, and rendering only the final turn meant
        // the rewrite was invisible until a reload pulled the stored
        // transcript, which read as the messages reordering themselves.
        const turns: ChatMessage[] =
          Array.isArray(data.assistantTurns) && data.assistantTurns.length > 0
            ? data.assistantTurns.map((m: { content: string }) => ({
                role: 'assistant' as const,
                content: m.content,
              }))
            : [{ role: 'assistant', content: data.reply as string }];
        const turnCount = turns.length;
        setMessages((prev) => {
          const next = [...prev];
          const lastIdx = next.length - 1;
          // The splice consumes the pending bubble, so no thinking dots linger.
          if (next[lastIdx]?.pending) next.splice(lastIdx, 1, ...turns);
          else next.push(...turns);
          return next;
        });
        // The turn index the draft belongs to. Sends are serialised by the
        // `sending` flag, so the arithmetic is safe: before the fetch this
        // appended the user turn and one pending bubble, and the splice below
        // replaces that bubble with `turns`.
        if (typeof data.draftText === 'string' && data.draftText.trim()) {
          const lastTurnIndex = optimisticBase + turnCount;
          setDraftTexts((prev) => ({ ...prev, [lastTurnIndex]: data.draftText }));
        }

        const writes = (data.dbWrites ?? []) as DbWrite[];
        // One toast per turn, not one per row. A refine turn routinely writes
        // the draft AND a knowledge entry, so this used to stack two cards on
        // every reply and the pile grew all session. The draft write is the one
        // worth announcing (it says where to look); otherwise announce the
        // first knowledge write and let the Context tab carry the rest.
        const headline =
          writes.find((w) => w.category === 'draft') ?? writes[0];
        if (headline) showAchievementToast(headline);
        // The assistant can send the reply itself. When it does, the refine
        // session is finished for the same reason it is when she sends from
        // the draft card, so let the parent close the panel.
        if (writes.some((w) => w.label === 'Reply sent')) onReplySent?.();
        if (writes.some((w) => w.category === 'draft')) onDraftUpdated?.();
        if (writes.some((w) => w.category === 'client_facts')) onClientFactsRecorded?.();

        /**
         * It said it saved something and it did not.
         *
         * The server decides this, from the writes it made rather than from
         * the words it chose, and it only ever says so when nothing was in
         * fact recorded. Rendered as a turn in the thread rather than a toast
         * because a toast disappears and this is a correction to what the
         * message directly above it just claimed.
         */
        if (data.nothingRecorded) {
          setMessages((prev) => [...prev, { role: 'assistant', content: t.nothingRecorded }]);
        }
      } else {
        setMessages((prev) => {
          const next = [...prev];
          const lastIdx = next.length - 1;
          if (next[lastIdx]?.pending) {
            next[lastIdx] = {
              role: 'assistant',
              content: t.errorReply(data.error || t.serverError),
            };
          }
          return next;
        });
      }
    } catch {
      setMessages((prev) => {
        const next = [...prev];
        const lastIdx = next.length - 1;
        if (next[lastIdx]?.pending) {
          next[lastIdx] = { role: 'assistant', content: t.serverUnreachable };
        }
        return next;
      });
      // The network never carried it, so nothing was persisted server-side and
      // giving the words back is safe. Only on the catch: a non-ok RESPONSE may
      // mean the turn was already stored, and restoring there would invite a
      // duplicate. She types offline, sends, and gets her message back.
      setInput(text);
      saveDraft('assistant', draftScope, text);
    } finally {
      setSending(false);
    }
  };

  const handleReset = async () => {
    if (!confirm(t.resetConfirm)) return;
    try {
      await fetch('/api/admin/assistant-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, action: 'reset', conversationId }),
      });
      setMessages([]);
      // Keyed by array index, so without this the old turn 0's translation
      // reappears under whatever the new turn 0 turns out to be.
      setTranslations({});
      translatedTurns.current.clear();
    } catch {
      toast({ title: t.resetFailed, status: 'error', duration: 3000 });
    }
  };

  // Voice input is now delegated to the shared <VoiceInput> component
  // (record via MediaRecorder → POST to /api/admin/transcribe →
  // OpenAI Whisper). The old browser-native SpeechRecognition flow
  // was fundamentally flaky on iOS Safari (per multiple debugging
  // sessions), Whisper is one HTTP round-trip and always works.
  // Handler just appends the transcript into the composer input.
  useEffect(() => {
    if (!seed?.submit || !seed.text || loading || sending) return;
    if (submittedSeedRef.current === seed.token) return;
    submittedSeedRef.current = seed.token;
    void handleSend(seed.text);
    // Keyed on the token and on the history having loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.token, loading]);

  // Live words while she talks, replaced by the final transcript (VoiceInput).
  const dictation = useDictationInto(input, setInput);

  return (
    <Flex
      direction="column"
      // The chat itself is the ONLY thing that scrolls, the outer
      // flex is fixed-height so header + composer stay put on mobile.
      // dvh (dynamic viewport height) plays nicely with iOS Safari's
      // collapsing address bar. minH removed so small phones don't
      // force page-scroll from a mismatched minimum.
      h={embedded ? '100%' : '100%'}
      minH={0}
      maxW="none"
      mx={embedded ? 0 : 'auto'}
      px={0}
      overflow="hidden"
    >
      {/* Header row, desktop shows the hint text; mobile keeps just
          the reset icon so vertical space is preserved. Reset button
          is an icon-only 36×36 button (with tooltip) to save the
          full-line real estate the old label chip was eating. */}
      <Flex align="center" justify="space-between" px={embedded ? 3 : 4} py={embedded ? 2.5 : 3} borderBottom="1px solid" borderColor="rgba(29, 26, 23, 0.07)" bg={embedded ? 'transparent' : 'white'} gap={2}>
        {/* Quick actions + the hint share the left side, so on mobile
            where the hint is hidden and this row held nothing but the
            right-aligned reset, the menu costs no extra vertical space.
            It used to sit on its own line above the composer, which on a
            phone was a whole row spent on one chip. */}
        <HStack spacing={3} minW={0}>
          {/* Translation toggle. Only in the refine panel, and only an icon:
              the header is already busy, and this is a preference she sets
              once rather than a control she works. */}
          {embedded && (
            <IconButton
              aria-label={showTranslations ? t.translateOff : t.translateOn}
              title={showTranslations ? t.translateOff : t.translateOn}
              icon={<Icon as={FaLanguage} boxSize={4} />}
              size="xs"
              variant={showTranslations ? 'solid' : 'ghost'}
              bg={showTranslations ? 'brand.surface' : 'transparent'}
              color={showTranslations ? 'brand.accentText' : 'gray.400'}
              onClick={toggleTranslations}
              flexShrink={0}
            />
          )}
          <Menu placement="bottom-start" autoSelect={false}>
            <MenuButton
              as={Button}
              variant="outline"
              size="sm"
              borderRadius="full"
              bg="white"
              borderColor="gray.200"
              fontWeight="500"
              _hover={{ borderColor: 'brand.accent' }}
              _active={{ bg: 'gray.50' }}
              flexShrink={0}
              leftIcon={<Icon as={FaRegLightbulb} boxSize={3.5} />}
              rightIcon={<Icon as={FaChevronDown} boxSize={2.5} />}
            >
              {t.quickActionsLabel}
            </MenuButton>
            <MenuList fontSize="sm" minW="280px" zIndex={20}>
              {t.quickActions.map((a, i) => (
                <Box key={a.label}>
                  {i === 2 && <MenuDivider />}
                  <MenuItem
                    onClick={() => setInput(a.prompt)}
                    _hover={{ bg: 'brand.surface' }}
                    _focus={{ bg: 'brand.surface' }}
                  >
                    {a.label}
                  </MenuItem>
                </Box>
              ))}
            </MenuList>
          </Menu>
          {/* Standalone tab only. Chakra breakpoints measure the VIEWPORT, not
              this column, so on a 1440px screen the `lg` hint still rendered
              inside a ~370px panel and shoved the quick-actions chip onto two
              lines. The hint is redundant there anyway, the panel header
              already says what the panel is. */}
          {!embedded && (
            <Text
              fontSize="xs"
              color="gray.500"
              fontWeight="400"
              display={{ base: 'none', lg: 'block' }}
              noOfLines={1}
            >
              {t.headerHint}
            </Text>
          )}
        </HStack>
        {messages.length > 0 && (
          <AdminIconButton icon={FaRedo} label={t.newConversation} iconSize={3.5}
            onClick={handleReset}
          />
        )}
      </Flex>

      {/* Message thread */}
      <Box
        ref={scrollRef}
        flex={1}
        overflowY="auto"
        // The thread's own ground (the Messages thread is #faf7f2 too), so the
        // white and espresso bubbles read as the same conversation there.
        bg="#faf7f2"
        p={{ base: 4, md: 6 }}
      >
        {loading ? (
          <Flex justify="center" py={12}>
            <Spinner size="sm" color="brand.accentText" />
          </Flex>
        ) : messages.length === 0 ? (
          <EmptyState
            title={t.emptyTitle}
            description={t.emptyDescription}
            prompts={t.suggestedPrompts}
            onSuggest={setInput}
          />
        ) : (
          <VStack spacing={4} align="stretch">
            {messages.map((m, i) => (
              <MessageBubble
                key={i}
                msg={m}
                // Gated on showTranslations, not just on `embedded`: the cache
                // is kept across a toggle so flipping back is instant, which
                // means the render has to be what hides them. Without this the
                // "hide" button only stopped fetching NEW ones and left every
                // translation already on screen sitting there.
                translation={embedded && showTranslations ? translations[i] : undefined}
                onTranslate={
                  embedded && m.role === 'assistant'
                    ? () => translateTurn(i, m.content, true)
                    : undefined
                }
                translating={translatingTurn === i}
                translateLabel={t.translateOn}
                translatingLabel={t.translatingTurn}
              />
            ))}
          </VStack>
        )}
      </Box>

      {/* Composer, textarea gets its own row on mobile so it isn't
          crushed to ~230px alongside the mic + send buttons. Mic is
          rendered as icon-only always; Send is icon-only on mobile
          (to keep the row balanced) and CTA-labeled on desktop. */}
      <Box
        /**
         * The same bar as the Messages composer, because it is the same
         * control and the two sit side by side in the refine panel.
         *
         * This was a bare Box with a top margin and nothing else: no padding,
         * no ground, no rule. Next to the Messages composer, which is a padded
         * white bar under a hairline, they read as two different components
         * rather than one component twice.
         *
         * The negative inline margin cancels the chat's own px on the embedded
         * path (see the outer Flex), so the bar runs edge to edge and its top
         * border draws a full line. Without it the rule stops 8px short at
         * both ends and the bar looks inset.
         *
         * Safe-area padding still clears the iOS home indicator when this pane
         * goes edge to edge; the admin container clears the fixed bottom nav.
         */
        px={{ base: 3, md: 4 }}
        pt={{ base: 3, md: 4 }}
        pb={{ base: 'calc(12px + env(safe-area-inset-bottom))', md: 4 }}
        borderTop="1px solid"
        borderColor="gray.100"
        bg="white"
        flexShrink={0}
      >
        {/* Chakra breakpoints measure the VIEWPORT, not this container, so
            inside the 420px refine panel on a 1440px screen the composer was
            still using the desktop ROW layout and the textarea collapsed to
            181px (measured). Embedded always stacks, so the field gets the
            panel's full width. */}
        {/* Embedded from lg up: field on the left, send stacked over mic in a
            narrow right column. The previous shape, field, then a button row
            beneath it, left that whole row mostly empty however the button
            was sized, which is the "wasted space" this replaces. Below lg the
            panel is full-screen and the stacked shape is right. */}
        <Stack
          direction={embedded ? { base: 'column', lg: 'row' } : { base: 'column', md: 'row' }}
          spacing={2}
          align={embedded ? { base: 'stretch', lg: 'stretch' } : { base: 'stretch', md: 'flex-end' }}
        >
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.placeholder}
            // Was rows={2}: about two lines visible, which is unusable when
            // drafting a client reply. Height is driven by minH rather than
            // rows so the two viewports can differ, the chat root is a FIXED
            // height on mobile (calc(100dvh - 260px)), so every pixel the
            // composer takes comes straight out of the message list. Desktop
            // has the room; a phone does not.
            rows={embedded ? 3 : 2}
            resize="vertical"
            // 120px from lg up is the Messages composer's figure, not a new
            // one: the button column beside this divides the row's height 2:1
            // and the mic cannot go below its own 48px, so the field's height
            // decides how send and mic split. A different number here made the
            // same two buttons come out different sizes in the two panes.
            minH={embedded ? { base: '112px', lg: '120px' } : { base: '56px', md: '96px' }}
            maxH={{ base: '40vh', md: '50vh' }}
            // 16px prevents iOS Safari from zooming the whole page in
            // when the textarea gets focused; matches the Messages tab.
            fontSize={{ base: '16px', md: 'sm' }}
            bg="white"
            borderColor="gray.300"
            _hover={{ borderColor: 'gray.400' }}
           
            // Character for character the Messages composer's handler, so the
            // two fields answer the same key the same way.
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              // An IME is mid-composition: Enter is picking a candidate, not
              // ending the message.
              if ((e.nativeEvent as unknown as { isComposing?: boolean }).isComposing) return;
              // Shift+Enter is always a newline, on every device.
              if (e.shiftKey) return;
              if (e.metaKey || e.ctrlKey) {
                e.preventDefault();
                void handleSend();
                return;
              }
              // Plain Enter sends, but ONLY where there is a real keyboard.
              // On a touch keyboard Enter is the only way to get a line break.
              if (hasHardwareKeyboard()) {
                e.preventDefault();
                void handleSend();
              }
            }}
            flex={1}
            isDisabled={sending}
          />
          {/* Mic + send row. Mic uses the shared VoiceInput component
              which records via MediaRecorder and posts to OpenAI
              Whisper on release, much more reliable than the
              browser's SpeechRecognition API on iOS Safari. */}
          {/* alignSelf, not just justify: the parent column stack stretches its
              children, so this row filled the panel and the send button grew
              with it (measured 303px). Shrinking the ROW to its content is what
              actually makes the button hug. */}
          {/* Embedded on a phone: the row spans the panel and send fills
              whatever the mic does not, because a hugging button left two
              thirds of the row as dead space. From lg up the panel is a
              420px column beside the thread, where a full-width send button
              is the thing that looks wrong, so it hugs there instead. */}
          {/* Desktop panel: a narrow icon column beside the field, send on the
              top two thirds, mic on the bottom third, both icon-only. A labelled
              send button was long and thin while the mic looked oversized for
              something rarely used on a keyboard; dropping the labels gives the
              field ~5/6 of the width. column-reverse keeps SEND on top without
              reordering the JSX, so the mic stays first in tab order. */}
          <Stack
            direction={embedded ? { base: 'row', lg: 'column-reverse' } : 'row'}
            spacing={2}
            justify={embedded ? { base: 'flex-start', lg: 'flex-start' } : { base: 'stretch', md: 'flex-end' }}
            w={embedded ? { base: '100%', lg: '68px' } : undefined}
            flex={embedded ? { lg: '0 0 68px' } : undefined}
            alignSelf={embedded ? { lg: 'stretch' } : undefined}
          >
            <VoiceInput
              adminPassword={adminPassword}
              language={lang}
              onTranscript={dictation.onTranscript}
              onLive={dictation.onLive}
              ariaLabelIdle={t.micRecordAria}
              ariaLabelRecording={t.micStopAria}
              ariaLabelUploading={lang === 'ru' ? 'Расшифровываю…' : 'Transcribing…'}
              variant="outline"
              size="lg"
              minW={embedded ? { base: '48px', lg: '100%' } : '48px'}
              minH={{ base: '48px', md: '44px' }}
              // Bottom third of the icon column on desktop.
              w={embedded ? { lg: '100%' } : undefined}
              h={embedded ? { lg: '100%' } : undefined}
              flex={embedded ? { base: '0 0 auto', lg: '1 1 0' } : '0 0 auto'}
              // Matches the Messages composer: the mic goes quiet while a
              // send is in flight rather than inviting a second input on top
              // of one already going out.
              isDisabled={sending}
            />
            <CTAButton
              onClick={() => void handleSend()}
              icon={FaPaperPlane}
              variant="solid"
              size={embedded ? 'sm' : 'md'}
              fullWidth={embedded ? true : { base: true, md: false }}
              // Top two thirds of the icon column on desktop.
              h={embedded ? { lg: '100%' } : undefined}
              flex={embedded ? { base: '1 1 auto', lg: '2 1 0' } : undefined}
              aria-label={t.send}
              isLoading={sending}
              loadingText="…"
              isDisabled={!input.trim()}
            >
              {/* Label on the phone row; icon-only in the desktop column. */}
              <Box as="span" display={embedded ? { base: 'inline', lg: 'none' } : 'inline'}>
                {t.send}
              </Box>
            </CTAButton>
          </Stack>
        </Stack>
        {/* The ⌘+Enter hint is gone. Two attempts to hide it by breakpoint
            still left it on screen, and it was never worth a row directly
            above the send button: it documented a shortcut that does not
            exist on a phone and that nobody needs told twice on a desktop.
            The shortcut itself still works, see the Textarea's onKeyDown. */}
      </Box>
    </Flex>
  );
};

function MessageBubble({
  msg,
  translation,
  onTranslate,
  translating,
  translateLabel,
  translatingLabel,
}: {
  msg: ChatMessage;
  /** Shown beneath the original, so both the sendable text and its meaning
   *  are visible at once. */
  translation?: string;
  /**
   * Manual trigger. The automatic pass uses a script heuristic, and a
   * heuristic can always be wrong about one turn; this makes "translate this"
   * reachable regardless, which is what was missing.
   */
  onTranslate?: () => void;
  translating?: boolean;
  translateLabel?: string;
  translatingLabel?: string;
}) {
  const isUser = msg.role === 'user';
  // The Messages thread's bubbles (2026-12-17): hers in espresso with cream
  // words, the assistant's on white with a soft shadow, each with a small
  // tail toward its side.
  return (
    <Flex justify={isUser ? 'flex-end' : 'flex-start'}>
      <Box
        maxW={{ base: '90%', md: '75%' }}
        bg={isUser ? '#2a2520' : 'white'}
        color={isUser ? '#f6efe3' : 'gray.800'}
        border={isUser ? 'none' : '1px solid'}
        borderColor="gray.100"
        borderRadius="18px"
        borderBottomLeftRadius={isUser ? '18px' : '6px'}
        borderBottomRightRadius={isUser ? '6px' : '18px'}
        boxShadow={isUser ? 'none' : '0 1px 2px rgba(37, 33, 29, 0.05), 0 6px 18px -12px rgba(37, 33, 29, 0.25)'}
        px={{ base: 3.5, md: 4 }}
        py={{ base: 2.5, md: 3 }}
        fontSize="sm"
        lineHeight="1.65"
        whiteSpace="pre-wrap"
        wordBreak="break-word"
      >
        {msg.pending ? <TypingDots /> : msg.content}
        {translation && !msg.pending && (
          <Box
            mt={2.5}
            pt={2.5}
            borderTop="1px solid"
            borderColor={isUser ? 'rgba(246, 239, 227, 0.2)' : 'rgba(201, 169, 110, 0.35)'}
            fontSize="xs"
            color={isUser ? 'rgba(246, 239, 227, 0.75)' : 'gray.600'}
            fontStyle="italic"
          >
            {translation}
          </Box>
        )}
        {!translation && !msg.pending && onTranslate && (
          <Box
            as="button"
            type="button"
            onClick={onTranslate}
            disabled={translating}
            mt={2}
            // The bubble is whiteSpace:pre-wrap, so an inline-flex chip flows
            // straight after the last word of the message. It needs its own row.
            display="flex"
            width="fit-content"
            alignItems="center"
            gap={1.5}
            fontSize="2xs"
            fontWeight="500"
            color={translating ? 'gray.400' : 'brand.accentText'}
            opacity={0.85}
            _hover={translating ? undefined : { opacity: 1, textDecoration: 'underline' }}
            cursor={translating ? 'default' : 'pointer'}
            minH={{ base: '32px', md: 'auto' }}
            sx={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <Icon as={FaLanguage} boxSize={2.5} />
            {translating ? translatingLabel : translateLabel}
          </Box>
        )}
      </Box>
    </Flex>
  );
}

/**
 * "…" indicator while the assistant is thinking. Three small dots
 * animating in a wave, matching the site's gold palette.
 */
function TypingDots() {
  return (
    <HStack spacing={1} py={1.5}>
      {[0, 1, 2].map((i) => (
        <Box
          key={i}
          w="6px"
          h="6px"
          borderRadius="full"
          bg="brand.accent"
          sx={{
            animation: `verobounce 1.2s ease-in-out ${i * 0.15}s infinite`,
            '@keyframes verobounce': {
              '0%, 60%, 100%': { opacity: 0.35, transform: 'scale(0.85)' },
              '30%': { opacity: 1, transform: 'scale(1.15)' },
            },
          }}
        />
      ))}
    </HStack>
  );
}

function EmptyState({
  title,
  description,
  prompts,
  onSuggest,
}: {
  title: string;
  description: string;
  prompts: string[];
  onSuggest: (text: string) => void;
}) {
  return (
    <VStack spacing={5} py={{ base: 8, md: 12 }} textAlign="center">
      <Flex
        w="64px"
        h="64px"
        borderRadius="full"
        bg="white"
        border="1px solid"
        borderColor="brand.accentBorder"
        boxShadow="0 8px 20px -14px rgba(37, 33, 29, 0.35)"
        align="center"
        justify="center"
        color="brand.accentText"
      >
        <Icon as={FaRegLightbulb} boxSize={6} />
      </Flex>
      <VStack spacing={1.5}>
        <Text fontFamily="heading" fontSize="1.5rem" fontWeight="500" lineHeight="1.2" color="gray.800">
          {title}
        </Text>
        <Text fontSize="sm" color="gray.500" fontWeight="400" maxW="380px" lineHeight="1.7">
          {description}
        </Text>
      </VStack>
      <VStack spacing={2} pt={2} align="stretch" w="100%" maxW="440px">
        {prompts.map((p) => (
          <Box
            key={p}
            as="button"
            type="button"
            onClick={() => onSuggest(p)}
            fontSize="sm"
            color="gray.700"
            bg="white"
            border="1px solid"
            borderColor="rgba(29, 26, 23, 0.07)"
            boxShadow="0 1px 2px rgba(37, 33, 29, 0.04)"
            _hover={{ borderColor: 'brand.accent', bg: 'white' }}
            _active={{ borderColor: 'brand.accent', bg: 'gray.50' }}
            borderRadius="14px"
            px={{ base: 4, md: 3.5 }}
            py={{ base: 3, md: 2.5 }}
            minH={{ base: '44px', md: 'auto' }}
            textAlign="left"
            cursor="pointer"
            transition="all 0.15s"
            sx={{ WebkitTapHighlightColor: 'transparent' }}
          >
            {p}
          </Box>
        ))}
      </VStack>
    </VStack>
  );
}

const TOAST_META: Record<DbWrite['type'], { icon: typeof LinePlus }> = {
  created: { icon: LinePlus },
  updated: { icon: FaCheck },
  deleted: { icon: LineTrash },
};

// (Old Web Speech API type declarations lived here, no longer
// needed now that voice input goes through Whisper via <VoiceInput>.)

export default AdminAssistantChat;
