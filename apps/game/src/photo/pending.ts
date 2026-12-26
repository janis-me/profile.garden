// The sign-in leaves the page, so a picture that waits for the permission to post goes into the browser's database, and
// the share window comes back with it. A mark in this tab's session storage says that one is on its way.
import { useEffect } from 'react';
import { useUi } from '../app/ui.ts';
import { usePhoto } from './store.ts';

const DATABASE = 'profile-garden';
const STORE = 'share';
const KEY = 'pending';
const ON_ITS_WAY = 'profile-garden:share';

interface Pending {
  blob: Blob;
  width: number;
  height: number;
  text: string;
  alt: string;
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('the browser did not store it'));
  });

/** Runs one request on the store and closes the database again. */
async function run<T>(ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const open = indexedDB.open(DATABASE, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const database = await done(open);
  try {
    return await done(ask(database.transaction(STORE, 'readwrite').objectStore(STORE)));
  } finally {
    database.close();
  }
}

/** Keeps the picture and its texts for the way back from the sign-in. */
export async function keepPending(): Promise<void> {
  const { picture, text, alt } = usePhoto.getState();
  if (picture) {
    const { blob, width, height } = picture;
    await run(store => store.put({ blob, width, height, text, alt } satisfies Pending, KEY));
    sessionStorage.setItem(ON_ITS_WAY, 'yes');
  }
}

export async function forgetPending(): Promise<void> {
  sessionStorage.removeItem(ON_ITS_WAY);
  await run(store => store.delete(KEY));
}

/** Opens the share window again with the picture from before the sign-in, whatever came of it. */
async function resume(): Promise<void> {
  if (sessionStorage.getItem(ON_ITS_WAY) === null) {
    return;
  }
  // at once, so a second mount does not start over
  sessionStorage.removeItem(ON_ITS_WAY);
  const pending = (await run(store => store.get(KEY))) as Pending | undefined;
  await forgetPending();
  if (pending) {
    const { blob, width, height, text, alt } = pending;
    usePhoto.getState().setPicture(blob, { width, height }, { text, alt });
    usePhoto.getState().set({ composing: 'bluesky', asked: true });
    useUi.getState().openWindow('share');
  }
}

export function usePendingShare(): void {
  useEffect(() => {
    resume().catch((e: unknown) => console.warn('the picture from before the sign-in is lost', e));
  }, []);
}
