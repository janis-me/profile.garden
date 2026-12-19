// Go to an account's plot by handle or DID. "/" focuses the field, Enter jumps, Escape leaves it. The page URL follows
// (`?plot=`), so it can be shared.
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Kbd } from '../ui/Panel.tsx';
import type { WorldData } from './load.ts';
import { travelTo } from './travel.ts';

export function Search({ world, onNotice }: { world: WorldData; onNotice: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === input.current) {
        input.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = useCallback(
    async (query: string) => {
      const note = await travelTo(world, query);
      if (note) {
        onNotice(note);
        return;
      }
      if (input.current) {
        input.current.value = '';
        input.current.blur();
      }
    },
    [world, onNotice],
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
    <form className="ui-search search" onSubmit={submit} aria-busy={busy}>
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
