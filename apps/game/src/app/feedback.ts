// Feedback goes out as a mail that the player's own mail program sends: the game has no server, and a page cannot send
// mail by itself. The unfinished text stays while the page is open, so closing the window does not lose it.
import { create } from 'zustand';
import type { Prefs } from '../settings.ts';

export const FEEDBACK_MAIL = 'garden@janis.me';
export const OWNER_PROFILE = 'https://bsky.app/profile/janis.me';

export type FeedbackKind = 'idea' | 'problem' | 'other';

const SUBJECT: Readonly<Record<FeedbackKind, string>> = {
  idea: 'An idea for profile.garden',
  problem: 'A problem in profile.garden',
  other: 'About profile.garden',
};

/** Windows hands a program no link longer than this (characters, encoded); other systems take more. */
const MAX_LINK = 2000;

interface Feedback {
  kind: FeedbackKind;
  text: string;
  /** Adds the technical details to the report of a problem. */
  details: boolean;
  setKind(kind: FeedbackKind): void;
  setText(text: string): void;
  setDetails(on: boolean): void;
}

export const useFeedback = create<Feedback>()(set => ({
  kind: 'idea',
  text: '',
  details: true,
  setKind: kind => set({ kind }),
  setText: text => set({ text }),
  setDetails: details => set({ details }),
}));

/** What helps to find a problem, and nothing about who the player is or where they are. */
export function technicalDetails(
  { quality, viewDistance }: Pick<Prefs, 'quality' | 'viewDistance'>,
  { backend, map, browser }: { backend: string; map: string; browser: string },
): string {
  return `${backend}, ${quality} quality, view ${viewDistance} m, map ${map}, ${browser}`;
}

/** The `mailto:` link with the text, or null if it is too long for some mail programs. `details` may be null. */
export function feedbackLink(kind: FeedbackKind, text: string, details: string | null): string | null {
  const body = details === null ? text.trim() : `${text.trim()}\n\n${details}`;
  // RFC 6068: line breaks in the body are CR LF
  const encoded = encodeURIComponent(body.replace(/\r?\n/g, '\r\n'));
  const link = `mailto:${FEEDBACK_MAIL}?subject=${encodeURIComponent(SUBJECT[kind])}&body=${encoded}`;
  return link.length > MAX_LINK ? null : link;
}
