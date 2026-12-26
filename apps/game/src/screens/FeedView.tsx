// Browses the feed of an account in any app that has one (core/apps): posts with their pictures, or repositories. More
// comes in when the end of the list is in view. Placeholders have the room of the first items, so nothing moves.
import type { FeedItem, FeedPage } from '@profile-garden/core';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { type FeedApp, filledPage, type Media } from './Media.ts';
import { Failed, OutLink, Quiet } from './parts.tsx';
import type { ScreenOwner } from './screenWindow.ts';
import { useLoaded } from './useLoaded.ts';

/** More is asked for this far (px) before the end of the list comes into view. */
const EARLY = 600;
const PLACEHOLDERS = 5;

const DATE = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const COUNT = new Intl.NumberFormat('en', { notation: 'compact' });

export function FeedView({ media, app, owner }: { media: Media; app: FeedApp; owner: ScreenOwner }) {
  const load = useCallback(() => media.feed(app, owner), [media, app, owner]);
  const [first, retry] = useLoaded(load);
  if (first.state === 'loading') {
    return <Placeholders />;
  }
  if (first.state === 'failed') {
    return <Failed what={app.feed.title} onRetry={retry} />;
  }
  return <Items key={owner.did} app={app} owner={owner} first={first.value} />;
}

function Placeholders() {
  return (
    <ul className="feed" aria-busy="true" aria-label="Loading">
      {Array.from({ length: PLACEHOLDERS }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the rows are all the same and never move
        <li key={i} className="feed__item">
          <Skeleton width="30%" />
          <Skeleton width="94%" />
          <Skeleton width="62%" />
        </li>
      ))}
    </ul>
  );
}

/** Items of two pages; something written in between shifts the second page, so it may repeat some. */
const joined = (a: FeedPage, b: FeedPage): FeedPage => {
  const known = new Set(a.items.map(i => i.id));
  return { items: [...a.items, ...b.items.filter(i => !known.has(i.id))], more: b.more };
};

function Items({ app, owner, first }: { app: FeedApp; owner: ScreenOwner; first: FeedPage }) {
  const [page, setPage] = useState(first);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const { more, items } = page;
  const next = useCallback(() => {
    if (!more) {
      return;
    }
    setState('loading');
    filledPage(more).then(
      p => {
        setPage(old => joined(old, p));
        setState('idle');
      },
      (e: unknown) => {
        console.warn('more of the feed not loaded', e);
        setState('failed');
      },
    );
  }, [more]);
  const end = useRef<HTMLDivElement>(null);
  useInView(end, state === 'idle' && items.length > 0 ? next : null);

  if (items.length === 0 && !more) {
    return (
      <Quiet>
        <p>{owner.name} has nothing here yet.</p>
        <OutLink href={app.url(owner)}>{app.name}</OutLink>
      </Quiet>
    );
  }
  return (
    <>
      <ul className="feed">
        {items.map(item => (
          <Item key={item.id} item={item} app={app} />
        ))}
      </ul>
      <div ref={end} className="feed__end">
        {more ? (
          <Button size="small" disabled={state === 'loading'} onClick={next}>
            {MORE[state]}
          </Button>
        ) : (
          <span className="ui-hint">That is all.</span>
        )}
      </div>
    </>
  );
}

const MORE = { idle: 'Show more', loading: 'Loading', failed: 'That did not load. Try again' };

/** Calls `seen` when the element comes near the visible part of the window. */
function useInView(ref: RefObject<HTMLElement | null>, seen: (() => void) | null): void {
  useEffect(() => {
    const el = ref.current;
    if (!(el && seen)) {
      return;
    }
    const observer = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && seen(), {
      root: el.closest('.ui-panel__body'),
      rootMargin: `0px 0px ${EARLY}px`,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, seen]);
}

function Item({ item, app }: { item: FeedItem; app: FeedApp }) {
  return (
    <li className="feed__item">
      {item.title === null ? null : <h3 className="feed__title">{item.title}</h3>}
      {item.text ? <p className="feed__text">{item.text}</p> : null}
      {item.pictures.length > 0 ? (
        <div className="feed__pictures" data-count={Math.min(item.pictures.length, 4)}>
          {item.pictures.slice(0, 4).map(p => (
            <img key={p.url} src={p.url} alt={p.alt} loading="lazy" referrerPolicy="no-referrer" />
          ))}
        </div>
      ) : null}
      {item.adult ? <p className="ui-hint">Marked as adult content, so its pictures are not shown here.</p> : null}
      <footer className="feed__foot">
        {item.at === null ? null : <time dateTime={item.at}>{dateText(item.at)}</time>}
        {item.counts.map(c => (
          <span key={c.label}>
            {COUNT.format(c.value)} {c.label}
          </span>
        ))}
        <OutLink href={item.url}>Open on {app.name}</OutLink>
      </footer>
    </li>
  );
}

/** Empty for a date that makes no sense: anybody can write anything into a record. */
function dateText(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? '' : DATE.format(at);
}
