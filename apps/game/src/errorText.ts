/** What to tell the player about something that was thrown. */
export function errorText(e: unknown): string {
  if (!(e instanceof Error)) {
    return String(e);
  }
  // the message of a failed check is a list in JSON
  const unreadable = e.name === 'ZodError' || e instanceof SyntaxError;
  return unreadable ? 'the data that came back is not what the game expects' : e.message;
}
