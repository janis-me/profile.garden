// Bluesky chats with other gardeners: whether an account takes messages from the player, and opening the chat.
import { isDid } from '@atcute/lexicons/syntax';
import { canMessage, convoUrl, convoWith } from '@profile-garden/core';
import { useEffect, useState } from 'react';
import { notify, releaseLook } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { type Account, ensureSession } from './auth.ts';

/** Answers of the chat service, by the player's account and the other one; for as long as the page is open. */
const answers = new Map<string, Promise<boolean>>();

/** The player walks past many plots; only those they stop at are asked about (ms). */
const STOP_MS = 300;

/**
 * Asks whether `did` takes messages from the player. The agent renews an expired access token only when the PDS
 * answers 401 with `invalid_token`; a proxied call to the chat service fails with a plain error instead, so the
 * session is brought up to date first.
 */
function reachable(account: Account, did: string): Promise<boolean> {
  const key = `${account.did} ${did}`;
  let answer = answers.get(key);
  if (!answer) {
    answer = ensureSession(account).then(() => isDid(did) && canMessage(account.client, did));
    answers.set(key, answer);
    // asked again next time
    answer.catch(() => answers.delete(key));
  }
  return answer;
}

/** Whether `did` takes messages from the player; undefined while that is not known. */
export function useReachable(account: Account | null, did: string): boolean | undefined {
  const [answer, setAnswer] = useState<boolean>();
  useEffect(() => {
    setAnswer(undefined);
    if (!account || account.did === did) {
      return;
    }
    let current = true;
    const id = setTimeout(() => {
      reachable(account, did).then(
        a => current && setAnswer(a),
        (e: unknown) => console.warn('chat service not reached', e),
      );
    }, STOP_MS);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [account, did]);
  return answer;
}

/**
 * Opens the chat with an account on bsky.app. The tab opens at once (a popup opened after an await is blocked) and
 * gets its address when the chat service has answered.
 */
export async function openChat(account: Account, did: string): Promise<void> {
  if (!isDid(did)) {
    return;
  }
  releaseLook();
  const tab = window.open('', '_blank');
  try {
    if (!(await reachable(account, did))) {
      tab?.close();
      notify(NO_MESSAGES);
      return;
    }
    await ensureSession(account);
    const id = await convoWith(account.client, did);
    if (tab) {
      tab.opener = null;
      tab.location.href = convoUrl(id);
    } else {
      window.location.assign(convoUrl(id));
    }
  } catch (e) {
    tab?.close();
    notify(`Could not open the chat: ${errorText(e)}`);
  }
}

export const NO_MESSAGES = 'They do not take messages from you';
