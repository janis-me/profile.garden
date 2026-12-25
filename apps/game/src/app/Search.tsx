// Go to an account's plot by handle or DID, in the menu. "/" opens the menu with this field focused, Enter jumps. The
// page URL follows (`?plot=`), so it can be shared.
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Kbd } from '../ui/Panel.tsx';
import type { WorldData } from './load.ts';
import { travelTo } from './travel.ts';
import { useUi } from './ui.ts';

export function Search({
  world,
  onNotice,
  onDone,
}: {
  world: WorldData;
  onNotice: (text: string) => void;
  /** After the jump: the menu closes. */
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const focus = useUi(s => s.searchFocus);

  useEffect(() => {
    if (focus) {
      input.current?.focus();
      useUi.getState().setSearchFocus(false);
    }
  }, [focus]);

  const go = useCallback(
    async (query: string) => {
      const note = await travelTo(world, query);
      if (note) {
        onNotice(note);
        return;
      }
      onDone();
    },
    [world, onNotice, onDone],
  );

  const submit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      const query = input.current?.value.trim() ?? '';
      if (!query || busy) {
        return;
      }
      setBusy(true);
      go(query)
        .catch((err: unknown) =>
          onNotice(`could not go to ${query}: ${err instanceof Error ? err.message : String(err)}`),
        )
        .finally(() => setBusy(false));
    },
    [go, onNotice, busy],
  );

  return (
    <form className="ui-search" onSubmit={submit} aria-busy={busy}>
      <svg className="ui-search__icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5 14 14" />
      </svg>
      <input
        ref={input}
        className="ui-search__input"
        type="search"
        placeholder={busy ? 'Finding the plot' : 'Go to a handle'}
        disabled={busy}
        aria-label="Go to a handle"
        autoComplete="off"
        spellCheck={false}
      />
      <Kbd>/</Kbd>
    </form>
  );
}
