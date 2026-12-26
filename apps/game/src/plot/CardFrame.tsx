// The card that hangs over what the player is at. The scene moves it there (PlotFocus.tsx).
import type { ReactNode } from 'react';
import { CardMenu } from './CardMenu.tsx';
import { cardAnchor, type Focus } from './focus.ts';
import type { MenuPage } from './menu.ts';

const place = (el: HTMLDivElement | null) => {
  cardAnchor.el = el;
};

export function CardFrame({
  kind,
  label,
  leaving,
  page,
  head,
}: {
  kind: Focus['kind'];
  label: string;
  leaving: boolean;
  page: MenuPage;
  head: ReactNode;
}) {
  return (
    <div ref={place} className="plot-card-anchor" style={{ visibility: 'hidden' }}>
      <section className="plot-card" data-kind={kind} data-leaving={leaving} aria-label={label}>
        <CardMenu page={page} live={!leaving} head={head} />
      </section>
    </div>
  );
}
