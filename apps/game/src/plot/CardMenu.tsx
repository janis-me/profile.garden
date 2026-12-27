// The plot card's menu, laid out like an interaction prompt in a game: a vertical list of rows, each with its key
// first, then the label and an optional second line. The first row is the main action. A row can open a page of
// its own (a chevron shows that); a page lists any number of rows and ends with Back (B, or Esc). A row that cannot
// run now stays in the list, dimmed, with the reason as its second line, and shakes when its key is pressed.
// Keys work while the player walks: the menu takes only the keys of its rows, never the movement keys. Every row is
// also a button, for touch screens and a free cursor. The card's size follows its page with a short animation.
import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { inputBlocked, look, useUi } from '../app/ui.ts';
import { KEYS, keyLabel } from '../player/keys.ts';
import { Icon } from '../ui/Icon.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { type MenuItem, type MenuPage, TURN_KEYS } from './menu.ts';

/** Length of the size change between pages (ms). */
const MORPH_MS = 260;
const MORPH_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
/** How long a row shows that its key was pressed (ms); matches `menu-row-refused` in plot.css. */
const PRESS_MS = 200;

/** Lists with more rows than this stand in two columns where there is room, so all of them are in view. */
const LONG = 5;

const BACK: Pick<MenuItem, 'id' | 'key' | 'label' | 'symbol'> = {
  id: 'back',
  key: KEYS.back,
  label: 'Back',
  symbol: 'back',
};

/** The rows that turn the pages of a long list; from the last page the next one is the first. */
function turnsOf({ parts }: MenuPage): [previous: MenuItem, next: MenuItem] | null {
  if (!parts) {
    return null;
  }
  const { at, of, to } = parts;
  return [
    { id: 'previous', key: TURN_KEYS.previous, label: 'Previous page', run: () => to((at + of - 1) % of) },
    { id: 'next', key: TURN_KEYS.next, label: 'Next page', run: () => to((at + 1) % of) },
  ];
}

export function CardMenu({
  page,
  live,
  head,
  blocked = inputBlocked,
}: {
  page: MenuPage;
  live: boolean;
  head?: ReactNode;
  /** Whether keys are for something else now. */
  blocked?: () => boolean;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<{ id: string; refused: boolean } | null>(null);
  useMorph(body, `${page.id}:${page.items.length}`);

  const back = page.back;
  const backRow: MenuItem | null = back ? { ...BACK, run: back } : null;
  const turns = turnsOf(page);
  const rows: MenuItem[] = [...page.items, ...(turns ?? []), ...(backRow ? [backRow] : [])];

  const press = useCallback((item: MenuItem) => {
    setPressed({ id: item.id, refused: item.disabled === true });
    if (!item.disabled) {
      item.run();
    }
  }, []);
  useEffect(() => {
    if (!pressed) {
      return;
    }
    const id = setTimeout(() => setPressed(null), PRESS_MS);
    return () => clearTimeout(id);
  }, [pressed]);

  // Esc while the mouse looks around reaches the browser first, which ends mouse look; MouseLook then goes back
  // through `ui.dialog` instead of opening the menu
  useEffect(() => {
    if (!back) {
      return;
    }
    const ui = useUi.getState();
    ui.setDialog(back);
    return () => ui.setDialog(null);
  }, [back]);

  useEffect(() => {
    if (!live) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || blocked()) {
        return;
      }
      const item = rows.find(r => r.key === e.code);
      if (item) {
        e.preventDefault();
        e.stopPropagation();
        press(item);
      } else if (e.code === 'Escape' && back) {
        // capture: the menu must not see it; the browser may end mouse look with this press too, and MouseLook must
        // not open the menu for it then
        e.preventDefault();
        e.stopPropagation();
        look.escUsedAt = performance.now();
        back();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  });

  const shows = (item: MenuItem) => (pressed?.id === item.id ? pressedAs(pressed.refused) : undefined);
  return (
    <div ref={body} className="plot-card__body">
      {head}
      {page.title ? (
        <p key={`${page.id}:title`} className="menu-title">
          {page.title}
        </p>
      ) : null}
      <ul
        key={page.id}
        className="menu-rows"
        data-long={Math.max(page.items.length, page.rows ?? 0) > LONG}
        data-reserved={page.rows !== undefined}
        aria-busy={page.loading === true}
      >
        {page.items.map(item => (
          <li key={item.id}>
            <Row item={item} pressed={shows(item)} onPress={press} />
          </li>
        ))}
        <SpareRows page={page} />
      </ul>
      {backRow ? (
        <div className="menu-back">
          <Row item={backRow} pressed={shows(backRow)} onPress={press} />
          {turns && page.parts ? (
            <div className="menu-turns">
              <Turn item={turns[0]} pressed={shows(turns[0])} onPress={press} />
              <span className="menu-turns__at" aria-live="polite">
                {page.parts.at + 1} of {page.parts.of}
              </span>
              <Turn item={turns[1]} pressed={shows(turns[1])} onPress={press} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** What stands in the room the page keeps for rows it does not have: placeholders while it loads. */
function SpareRows({ page }: { page: MenuPage }) {
  const spare = Math.max(0, (page.rows ?? 0) - page.items.length);
  return Array.from({ length: spare }, (_, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the rows are all the same and never move
    <li key={`${page.loading ? 'loading' : 'spare'}-${i}`} className="menu-row menu-row--spare">
      <span className="menu-row__key" />
      {page.loading ? <Skeleton className="menu-row__icon-spare" /> : null}
      <span className="menu-row__text">
        <span className="menu-row__label">{page.loading ? <Skeleton width="45%" /> : '\u00a0'}</span>
        <span className="menu-row__detail">{page.loading ? <Skeleton width="80%" /> : '\u00a0'}</span>
      </span>
    </li>
  ));
}

const pressedAs = (refused: boolean): 'yes' | 'refused' => (refused ? 'refused' : 'yes');

interface RowProps {
  item: MenuItem;
  pressed: 'yes' | 'refused' | undefined;
  onPress: (item: MenuItem) => void;
}

/** A row that is only its key and an arrow. */
function Turn({ item, pressed, onPress }: RowProps) {
  const click = useCallback(() => onPress(item), [onPress, item]);
  return (
    <button
      type="button"
      className="menu-row menu-turn"
      data-turn={item.id}
      data-pressed={pressed}
      aria-label={item.label}
      title={item.label}
      onClick={click}
    >
      <span className="menu-row__key" aria-hidden="true">
        {item.key ? keyLabel(item.key) : null}
      </span>
      <Icon name="next" />
    </button>
  );
}

function Row({ item, pressed, onPress }: RowProps) {
  const click = useCallback(() => onPress(item), [onPress, item]);
  return (
    <button
      type="button"
      className="menu-row"
      data-primary={item.primary === true}
      data-pressed={pressed}
      aria-disabled={item.disabled === true}
      onClick={click}
    >
      <span className="menu-row__key" aria-hidden={item.key === undefined}>
        {item.key ? keyLabel(item.key) : null}
      </span>
      {item.symbol ? (
        <span className="menu-row__symbol">
          <Icon name={item.symbol} />
        </span>
      ) : null}
      {item.icon ? (
        <span className="menu-row__icon" aria-hidden="true">
          {item.icon}
        </span>
      ) : null}
      <span className="menu-row__text">
        <span className="menu-row__label">{item.label}</span>
        {item.detail ? <span className="menu-row__detail">{item.detail}</span> : null}
      </span>
      {item.opens ? (
        <span className="menu-row__more">
          <Icon name="next" />
        </span>
      ) : null}
    </button>
  );
}

/**
 * Animates an element's size when `key` changes, from its size after the previous change to its new one. The size is
 * read in the layout effect, before the browser paints the new content.
 */
function useMorph(ref: RefObject<HTMLElement | null>, key: string): void {
  const last = useRef<{ w: number; h: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when `key` (what changes the size) changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const f = last.current;
    last.current = { w, h };
    if (!f || (f.w === w && f.h === h) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    el.animate(
      [
        { width: `${f.w}px`, height: `${f.h}px` },
        { width: `${w}px`, height: `${h}px` },
      ],
      { duration: MORPH_MS, easing: MORPH_EASING },
    );
  }, [ref, key]);
}
