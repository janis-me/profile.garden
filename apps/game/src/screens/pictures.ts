// Turns what an app says into the picture on a screen.
import type { Actor } from '@profile-garden/core';
import { itemText, type ScreenPicture } from './drawScreen.ts';
import { type Broadcast, isFeed, type Media, type ScreenApp, screenApp } from './Media.ts';

export const idle = (line: string | null = null): ScreenPicture => ({ kind: 'idle', line });

const PICTURE_MS = 15_000;

/** Loads a picture that a canvas may read; null if it does not arrive. */
function loadImage(url: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  const late = new Promise<null>(done => setTimeout(() => done(null), PICTURE_MS));
  return Promise.race([image.decode().then(() => image), late]).catch(() => null);
}

/** A live stream; its picture stays off the screen if the streamer warns about anything. */
export async function livePicture({ stream, details }: Broadcast, name: string): Promise<ScreenPicture> {
  const url = details.warnings.length === 0 ? details.picture : null;
  const image = url === null ? null : await loadImage(url);
  return image ? { kind: 'live', image, name, title: stream.title } : idle(`${name} is live`);
}

async function appPicture(media: Media, app: ScreenApp, owner: Actor & { name: string }): Promise<ScreenPicture> {
  if (isFeed(app)) {
    const { items } = await media.feed(app, owner);
    const text = items.map(itemText).find(t => t !== null);
    return text ? { kind: 'text', heading: app.feed.title, name: owner.name, text } : idle(app.name);
  }
  const broadcast = await media.broadcast(app, owner.did);
  return broadcast ? livePicture(broadcast, owner.name) : idle('Not live right now');
}

/** What a plot's screen shows; the quiet garden for a source this version does not know. */
export async function plotPicture(
  media: Media,
  source: string | null,
  owner: Actor & { name: string },
): Promise<ScreenPicture> {
  const app = screenApp(source);
  if (!app) {
    return idle();
  }
  try {
    return await appPicture(media, app, owner);
  } catch (e) {
    console.warn(`screen of ${owner.did} has nothing to show`, e);
    return idle(app.name);
  }
}
