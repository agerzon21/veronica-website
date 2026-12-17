import Segmented from './ui/Segmented';
import { Box, Flex, Select, Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import AdminAssistantChat from './AdminAssistantChat';
import AdminAssistantData from './AdminAssistantData';
import { useAdminLang } from '../i18n/admin';
import AdminPageHeader from './ui/AdminPageHeader';

/**
 * "Assistant" tab in /admin, two internal sub-tabs:
 *   1. Chat, Vero talks to her AI business assistant in her chosen
 *              language (Russian by default; togglable to English so
 *              admins helping her can chat in their own language).
 *              The assistant reads + writes the ai_context knowledge
 *              base via tool calls, so shaping the customer-facing
 *              reply engine becomes a conversation instead of a
 *              spreadsheet.
 *   2. Data, the underlying facts, in a card view with search +
 *              inline editing. Useful for quick browsing / manual
 *              cleanup / seeing what the chatbot recently added.
 *
 * The chat is the primary experience; data is the escape hatch.
 * Landing on the Chat tab by default is deliberate.
 *
 * Language is persisted per-browser via localStorage so Vero's phone
 * stays RU and an admin's laptop can stay EN independently.
 */

interface Props {
  adminPassword: string;
}

type SubTab = 'chat' | 'data';

/** Only what the picker renders. The endpoint returns a great deal more. */
interface PickerConversation {
  id: string;
  platform: string;
  contact_name: string | null;
  contact_handle: string | null;
  external_user_id: string;
}

const AdminAssistant = ({ adminPassword }: Props) => {
  const { t } = useAdminLang();
  const [subTab, setSubTab] = useState<SubTab>('chat');

  /**
   * Which customer this chat is about, or null for the general thread.
   *
   * This tab used to pass nothing. The assistant builds its customer context
   * block only for a conversation-scoped chat, so on this tab it had no name,
   * no thread digest, no conversation_id and no portal state, and the
   * instruction that tells it what to do with those lives INSIDE the block
   * that did not render. That is why it handed Vero a draft addressed to
   * "[Client's Name]" while the name sat in the conversation she was asking
   * about.
   *
   * Picked explicitly rather than guessed. Inferring the customer from names
   * in her message would sometimes load the wrong person's thread, contract
   * status and portal state, and a confidently wrong draft about someone
   * else's booking is worse than a blank.
   */
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<PickerConversation[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/messages-list', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword }),
        });
        const data = await res.json();
        // The key is `conversations`, which is what this endpoint has always
        // called it. Anything else means the shape changed, and an empty list
        // is a better failure than a crash: the picker disappears and the
        // general thread still works.
        if (!cancelled) setConversations(Array.isArray(data?.conversations) ? data.conversations : []);
      } catch {
        if (!cancelled) setConversations([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminPassword]);

  const nameOf = (c: PickerConversation) =>
    c.contact_name || c.contact_handle || c.external_user_id;

  return (
    <Flex
      direction="column"
      maxW="admin"
      mx="auto"
      // The chat fills what the page leaves it, so the box she types in is always on the screen.
      h={subTab === 'chat' ? { base: 'calc(100dvh - 100px - env(safe-area-inset-top) - env(safe-area-inset-bottom))', md: 'calc(100dvh - 68px)' } : undefined}
      minH={subTab === 'chat' ? { base: '440px', md: '520px' } : undefined}
    >
      <AdminPageHeader title={t.assistant.tabTitle} sub={<Box as="span" display={{ base: 'none', md: 'inline' }}>{t.assistant.subtitle}</Box>}>
        <Segmented
          options={[
            { value: 'chat', label: t.assistant.subtabChat },
            { value: 'data', label: t.assistant.subtabData },
          ] as const}
          value={subTab}
          onChange={setSubTab}
        />
      </AdminPageHeader>

      {subTab === 'chat' ? (
        <>
          {/* Hidden entirely when there is nothing to pick, so a fresh
              install does not show an empty control. */}
          {conversations !== null && conversations.length > 0 && (
            <Flex align="center" gap={3} mb={3} flexShrink={0}>
              <Text as="label" htmlFor="assistant-about" fontSize="sm" color="gray.600" whiteSpace="nowrap">{t.assistant.conversationLabel}</Text>
              <Select
                id="assistant-about"
                value={conversationId ?? ''}
                onChange={(e) => setConversationId(e.target.value || null)}
                fontSize={{ base: '16px', md: 'sm' }}
                h="44px"
                bg="white"
                maxW={{ md: '320px' }}
                title={t.assistant.conversationHint}
              >
                <option value="">{t.assistant.conversationNone}</option>
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {nameOf(c)}
                  </option>
                ))}
              </Select>
            </Flex>
          )}
          {/* Deliberately NOT keyed on the conversation. The chat already
              handles a scope switch itself: it reloads the transcript on a
              conversationId change and parks the half-typed composer text
              under the scope it was typed in. Remounting would skip that
              parking step and throw her draft away. */}
          <Box flex="1" minH={0} bg="white" border="1px solid" borderColor="gray.200" borderRadius="lg" overflow="hidden">
            <AdminAssistantChat adminPassword={adminPassword} conversationId={conversationId} />
          </Box>
        </>
      ) : (
        <AdminAssistantData adminPassword={adminPassword} />
      )}
    </Flex>
  );
};


export default AdminAssistant;
