// The likes of one garden: whether the player likes it, and how many accounts do.
import { countLikes } from '@profile-garden/core';
import { useEffect, useState } from 'react';
import { useStore } from '../plot/store.ts';
import type { Marks } from './marks.ts';

/** Counts by DID, asked for once per visit to the page. `own`: the player's like was in it. */
const counts = new Map<string, { total: number; own: boolean }>();

/** The count comes later, or never when the index does not answer; it is null until then. */
export function useLikes(marks: Marks, did: string): { liked: boolean; count: number | null } {
  const liked = useStore(marks.store, s => s.likes.has(did));
  const [count, setCount] = useState(counts.get(did) ?? null);
  useEffect(() => {
    setCount(counts.get(did) ?? null);
    if (counts.has(did)) {
      return;
    }
    let current = true;
    countLikes(did).then(
      total => {
        const found = { total, own: marks.store.get().likes.has(did) };
        counts.set(did, found);
        if (current) {
          setCount(found);
        }
      },
      (e: unknown) => console.warn('likes not counted', e),
    );
    return () => {
      current = false;
    };
  }, [marks, did]);
  return { liked, count: count && Math.max(0, count.total + Number(liked) - Number(count.own)) };
}
