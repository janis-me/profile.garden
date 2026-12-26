// Direct messages through Bluesky's chat service. bsky.app has no link that opens a chat with an account by DID or
// handle, only by conversation id, so the id comes from the chat service first. Needs a signed-in client whose
// session allows this call (an `rpc:` OAuth scope for it).
import type {} from '@atcute/bluesky';
import { type Client, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

/** The chat service, as an atproto-proxy target: the PDS forwards the calls there. */
export const CHAT_SERVICE = 'did:web:api.bsky.chat#bsky_chat';

/** The id of the conversation between the signed-in account and `other`; the service creates it if needed. */
export async function convoWith(client: Client, other: Did): Promise<string> {
  const chat = client.clone({ proxy: CHAT_SERVICE });
  const { convo } = await ok(chat.get('chat.bsky.convo.getConvoForMembers', { params: { members: [other] } }));
  return convo.id;
}

/**
 * Whether the chat service lets the signed-in account write to `other`: they may take messages from nobody or only from
 * accounts they follow, or one of the two blocks the other.
 */
export async function canMessage(client: Client, other: Did): Promise<boolean> {
  const chat = client.clone({ proxy: CHAT_SERVICE });
  const { canChat } = await ok(chat.get('chat.bsky.convo.getConvoAvailability', { params: { members: [other] } }));
  return canChat;
}

/** The conversation on bsky.app. */
export const convoUrl = (id: string): string => `https://bsky.app/messages/${encodeURIComponent(id)}`;
