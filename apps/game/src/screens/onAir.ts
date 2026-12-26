import { create } from 'zustand';
import type { PublicBroadcast } from './Media.ts';

/** What the public screen shows now, for its card; null while nobody fit for it is live. */
export const useOnAir = create<{ broadcast: PublicBroadcast | null }>()(() => ({ broadcast: null }));
