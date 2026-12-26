// Where a picture can go. A new place is one more entry in SHARE_TARGETS: either something that happens at a press, or a
// form of its own.
import type { ComponentType } from 'react';
import type { Game } from '../app/load.ts';
import type { IconName } from '../ui/icons.ts';
import { BlueskyPost } from './BlueskyPost.tsx';
import { toBlob, toCanvas } from './image.ts';
import type { Picture } from './store.ts';

interface Target {
  id: string;
  label: string;
  icon: IconName;
}

export interface QuickTarget extends Target {
  /** Whether this browser can do it. */
  works(picture: Picture): boolean;
  /** Does it, and returns what to tell the player; null if that is plain to see. */
  share(picture: Picture): Promise<string | null>;
}

export interface FormTarget extends Target {
  Form: ComponentType<{ game: Game; picture: Picture }>;
}

/** For example profile-garden-2026-12-26-154210.jpg, in the player's own time. */
function fileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  return `profile-garden-${day}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.jpg`;
}

const asFile = ({ blob }: Picture) => new File([blob], fileName(), { type: blob.type });

const save: QuickTarget = {
  id: 'save',
  label: 'Save',
  icon: 'save',
  works: () => true,
  share: picture => {
    const a = document.createElement('a');
    a.href = picture.url;
    a.download = fileName();
    a.click();
    return Promise.resolve(null);
  },
};

const copy: QuickTarget = {
  id: 'copy',
  label: 'Copy',
  icon: 'copy',
  works: () => typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write !== undefined,
  share: async picture => {
    // browsers take only PNG; the item gets the promise, because Safari wants the call within the press
    const png = toCanvas(picture.blob).then(canvas => toBlob(canvas, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return 'The picture is in your clipboard.';
  },
};

const system: QuickTarget = {
  id: 'system',
  label: 'Share',
  icon: 'share',
  works: picture => navigator.canShare?.({ files: [asFile(picture)] }) === true,
  share: async picture => {
    try {
      await navigator.share({ files: [asFile(picture)] });
    } catch (e) {
      // the player closed the list of the system
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        throw e;
      }
    }
    return null;
  },
};

const bluesky: FormTarget = { id: 'bluesky', label: 'Post on Bluesky', icon: 'cloud', Form: BlueskyPost };

export const SHARE_TARGETS: readonly (QuickTarget | FormTarget)[] = [save, copy, system, bluesky];
