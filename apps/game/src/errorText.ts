/** What to tell the player about something that was thrown. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
