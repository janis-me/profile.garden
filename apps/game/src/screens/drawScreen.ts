// The picture on a screen in the world, drawn once whenever what it shows changes. The canvas is small and its pixels are
// shown as they are, in the size of the pixels of the world around it.
import type { FeedItem } from '@profile-garden/core';

export type ScreenPicture =
  /** Nothing to show: a quiet garden, with a line below it if there is something to say. */
  | { kind: 'idle'; line: string | null }
  | { kind: 'text'; heading: string; name: string; text: string }
  | { kind: 'live'; image: CanvasImageSource & { width: number; height: number }; name: string; title: string };

/** Canvas pixels of the screens on plots; the public screen has twice as many each way. */
export const SCREEN_PIXELS = { width: 256, height: 144 } as const;

const FONT = '"Jersey 10", system-ui, sans-serif';
/** Light on dark, like a real screen: a bright one would outshine the garden around it. */
const INK = { ground: '#1c2433', bar: '#3f6e2c', light: '#f3e1b4', muted: '#cdb081', live: '#a8321f' };

/** Breaks a text into at most `lines` lines that fit; a word that is too long is broken, and what is cut off ends in "...". */
export function wrap(text: string, lines: number, fits: (line: string) => boolean): string[] {
  const out: string[] = [];
  let line = '';
  const words = text.split(/\s+/).filter(Boolean);
  while (words.length > 0) {
    const word = words.shift() ?? '';
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    let rest = word;
    if (line === '') {
      const chars = [...word];
      let n = chars.length - 1;
      while (n > 1 && !fits(chars.slice(0, n).join(''))) {
        n--;
      }
      line = chars.slice(0, n).join('');
      rest = chars.slice(n).join('');
    }
    out.push(line);
    line = '';
    words.unshift(rest);
    if (out.length === lines) {
      break;
    }
  }
  if (out.length < lines) {
    return line ? [...out, line] : out;
  }
  let last = out[lines - 1] ?? '';
  while (last && !fits(`${last}...`)) {
    last = [...last].slice(0, -1).join('').trimEnd();
  }
  out[lines - 1] = `${last}...`;
  return out;
}

/** A post or repository as the text of a screen; null for one that is for adults or has no words. */
export function itemText(item: FeedItem): string | null {
  const text = [item.title, item.text].filter(Boolean).join(': ');
  return item.adult || !text ? null : text;
}

type Context = CanvasRenderingContext2D;

function write(c: Context, text: string, x: number, y: number, size: number, colour: string, room: number): void {
  c.font = `${size}px ${FONT}`;
  c.fillStyle = colour;
  c.textBaseline = 'middle';
  c.fillText(wrap(text, 1, l => c.measureText(l).width <= room)[0] ?? '', x, y);
}

/** Blocks of this many canvas pixels make the garden that stands on an idle screen. */
const BLOCK = 4;

function garden(c: Context, w: number, h: number): void {
  c.fillStyle = '#8fb4c4';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#e0b458';
  c.fillRect(w * 0.72, h * 0.14, h * 0.17, h * 0.17);
  const hills = [
    { colour: '#7ea45f', y: 0.6, high: 0.1, long: 0.9, at: 0.3 },
    { colour: '#5f8a42', y: 0.72, high: 0.08, long: 1.4, at: 2.1 },
  ];
  for (const { colour, y, high, long, at } of hills) {
    c.fillStyle = colour;
    for (let x = 0; x < w; x += BLOCK) {
      const top = (y - Math.sin((x / w) * Math.PI * 2 * long + at) * high) * h;
      const step = Math.round(top / BLOCK) * BLOCK;
      c.fillRect(x, step, BLOCK, h - step);
    }
  }
}

function cover(c: Context, image: { width: number; height: number } & CanvasImageSource, w: number, h: number): void {
  const k = Math.max(w / image.width, h / image.height);
  c.drawImage(image, (w - image.width * k) / 2, (h - image.height * k) / 2, image.width * k, image.height * k);
}

export function drawScreen(c: Context, picture: ScreenPicture): void {
  const { width: w, height: h } = c.canvas;
  const bar = Math.round(h * 0.17);
  const size = Math.round(h * 0.16);
  const pad = Math.round(h * 0.06);
  switch (picture.kind) {
    case 'idle':
      garden(c, w, h);
      if (picture.line !== null) {
        c.fillStyle = INK.bar;
        c.fillRect(0, h - bar, w, bar);
        write(c, picture.line, pad, h - bar / 2, size, INK.light, w - 2 * pad);
      }
      return;
    case 'text': {
      c.fillStyle = INK.ground;
      c.fillRect(0, 0, w, h);
      c.fillStyle = INK.bar;
      c.fillRect(0, 0, w, bar);
      write(c, `${picture.name}: ${picture.heading}`, pad, bar / 2, size, INK.light, w - 2 * pad);
      c.font = `${size}px ${FONT}`;
      c.fillStyle = INK.light;
      const step = size * 1.02;
      const lines = Math.floor((h - bar - pad) / step);
      wrap(picture.text, lines, l => c.measureText(l).width <= w - 2 * pad).forEach((line, i) => {
        c.fillText(line, pad, bar + pad + step * (i + 0.5));
      });
      return;
    }
    case 'live': {
      cover(c, picture.image, w, h);
      c.fillStyle = 'rgb(43 32 24 / 80%)';
      c.fillRect(0, h - bar * 1.9, w, bar * 1.9);
      write(c, picture.name, pad, h - bar * 1.42, size, INK.light, w - 2 * pad);
      write(c, picture.title, pad, h - bar * 0.52, size * 0.85, INK.muted, w - 2 * pad);
      c.font = `${size}px ${FONT}`;
      const badge = c.measureText('LIVE').width + pad;
      c.fillStyle = INK.live;
      c.fillRect(pad, pad, badge, bar);
      write(c, 'LIVE', pad * 1.5, pad + bar / 2, size, INK.light, badge);
      return;
    }
  }
}
