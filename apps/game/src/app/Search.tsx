// Go to an account's plot by handle or DID. "/" focuses the field, Enter jumps, Escape leaves it.
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';
import { groundAt } from '../snapshot/groundHeight.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import type { WorldData } from './load.ts';

export function Search({ world, onNotice }: { world: WorldData; onNotice: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      } else if (e.key === 'Escape') {
        input.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = useCallback(
    async (query: string) => {
      const spawn = await resolveSpawn(world.snapshot, query, world.client);
      if (spawn.note) {
        onNotice(spawn.note);
        return;
      }
      const y = await groundAt(world.snapshot, spawn.x, spawn.z);
      world.player.teleport = { x: spawn.x, y, z: spawn.z, heading: spawn.heading ?? world.player.heading };
      const url = new URL(location.href);
      url.searchParams.set('at', query);
      history.replaceState(null, '', url);
      input.current?.blur();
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
    <form className="overlay search" onSubmit={submit}>
      <input ref={input} type="search" placeholder="Go to a handle ( / )" disabled={busy} aria-label="Go to a handle" />
    </form>
  );
}
