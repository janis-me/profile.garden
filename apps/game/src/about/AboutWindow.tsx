// "About profile.garden": what the game is built on and how its map is made. Everything to read is in this file, apart
// from the labels inside the figures; numbers come from the map build (data/numbers.json), so they change with the map.
import { type ReactNode, useEffect, useRef } from 'react';
import { useUi } from '../app/ui.ts';
import { useFlight } from '../map/flight.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Panel } from '../ui/Panel.tsx';
import { AccountFigure } from './AccountFigure.tsx';
import numbers from './data/numbers.json' with { type: 'json' };
import { GroupMap } from './GroupMap.tsx';
import { MoveMap } from './MoveMap.tsx';
import { NameCards } from './NameCards.tsx';
import { PictureCanvas } from './PictureCanvas.tsx';
import { usePicture } from './picture.ts';
import { Squares } from './Squares.tsx';
import { Village } from './Village.tsx';

const n = (value: number): string => value.toLocaleString('en');
const million = (value: number): string => `${(value / 1e6).toFixed(1)} million`;
const billion = (value: number): string => `${(value / 1e9).toFixed(1)} billion`;
const { rules } = numbers;

const back = () => useUi.getState().back();
const searchMap = () => {
  useFlight.getState().setSearch(true);
  useUi.getState().selectWindow('map');
};

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="part">
      <h3 className="part__title">{title}</h3>
      {children}
    </section>
  );
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function AboutWindow() {
  const picture = usePicture();
  const page = useRef<HTMLElement>(null);
  // so that the arrow keys, Page Down and Space scroll it
  useEffect(() => page.current?.focus({ preventScroll: true }), []);
  return (
    <Panel title="About profile.garden" icon="flower" className="about" onClose={back}>
      <article ref={page} className="about__page" tabIndex={-1}>
        <header className="hero">
          {picture === null || picture === 'failed' ? null : (
            <PictureCanvas picture={picture} level={1} chosen={null} label="The whole map from above" />
          )}
          <p className="hero__sign">{million(numbers.gardens)} gardens on one map</p>
        </header>
        <p className="lede">
          Somewhere on this map is a neighbourhood full of birdwatchers. There is another one for board games, and a
          whole region where people write in German. We did not plan any of them. They are there because the people in
          them follow the same accounts, and the map puts such people next to each other.
        </p>

        <Part title="First, the AT Protocol">
          <p>
            You probably know Bluesky, the app for short posts. Bluesky is built on the AT Protocol, or atproto for
            short. That is an open set of rules for social apps, and anybody can build one with it. There are apps for
            code, for live video and for blogs, and this game is one too.
          </p>
          <p>
            All of these apps use the same account. If you signed up on Bluesky, you already have one, and you can sign
            in here with it. What you make in an app is saved in your account, not in the app. That is true for your
            posts on Bluesky and for the garden you build here. Other apps can read it, and if an app shuts down, you
            still have your things.
          </p>
          <AccountFigure />
          <p>
            Most of it is public. This is how the game can show somebody's posts on a screen in their garden, and how we
            could make this map without asking Bluesky for anything.
          </p>
        </Part>

        <Part title="It starts with a list of follows">
          <p>
            When you follow somebody on Bluesky, that goes into your account as well, where everybody can read it. The
            ArtaQuest Foundation has collected these follows in{' '}
            <Out href="https://huggingface.co/datasets/artaquest/bluesky-follow-graph">
              a dataset that anybody can download
            </Out>
            . We use their copy from November 2026. It has {million(numbers.accounts)} accounts and{' '}
            {billion(numbers.follows)} follows.
          </p>
          <p>
            These follows alone decide where a garden goes. We do not use posts, likes or pictures for it. If you have
            an atproto account but never followed anybody on Bluesky, the map does not know you yet.
          </p>
        </Part>

        <Part title="Who gets a garden">
          <p>
            Most of those accounts are not used any more. If they all had a garden, you would walk past empty plots all
            day. So an account needs at least {rules.min_edges} follows and followers together, and it must have
            followed somebody in the {rules.active_days} days before the copy was made. For accounts with{' '}
            {n(rules.known_followers)} followers or more, once in the last year is enough. Accounts that follow more
            than {n(rules.max_follows)} others are left out, because those are mostly bots.
          </p>
          <p>
            Some people do not want to be seen by everybody. Bluesky has a setting that asks apps to show your account
            only to people who are signed in. Anybody can walk around in this game without signing in, so the{' '}
            {n(numbers.signedInOnly)} active accounts with that setting are not on the map. Another {n(numbers.gone)}{' '}
            were deleted, suspended or switched off since the copy was made.
          </p>
          <Squares />
        </Part>

        <Part title="Who is like whom">
          <p>
            Two accounts are alike when they follow the same people, or when the same people follow them. Not every
            follow says the same amount. Millions of people follow the big news sites, so that says little about you. If
            you and somebody else both follow a small account about owls, you probably have something to talk about.
          </p>
          <p>Try it in this small village.</p>
          <Village />
          <p>
            For the real map, a computer does this for all {million(numbers.gardens)} accounts, and finds the 15 that
            are most like each of them.
          </p>
        </Part>

        <Part title="Regions, towns and neighbourhoods">
          <p>
            Now picture a piece of string from every account to its 15 closest matches. In some places there is a lot of
            string between the same people, and only a little that leads away from them. Those people are a group.
          </p>
          <p>
            We look for the biggest groups first and call them regions. Then we look for towns inside each region, and
            for neighbourhoods inside each town. The map has {numbers.regions} regions, {numbers.towns} towns and{' '}
            {numbers.neighbourhoods} neighbourhoods. A typical neighbourhood has about{' '}
            {n(Math.round(numbers.neighbourhoodSize / 100) * 100)} gardens.
          </p>
          <GroupMap />
          <p>
            The borders are less exact than they look. Somebody in the middle of a group clearly belongs there, but at
            the edge it could often have gone either way.
          </p>
        </Part>

        <Part title="From a heap to a world">
          <p>
            Next, the strings start to pull. All accounts lie on a big table. Everybody is dragged towards the people
            they are tied to, and pushed away a little from everybody else. After a thousand small steps, people who are
            alike lie next to each other.
          </p>
          <p>
            What we have then is one big heap. In some spots people lie on top of each other, and there is no room for a
            single garden. Three things turn it into land:
          </p>
          <ol>
            <li>
              We cut the heap along the borders of the regions, into {numbers.pieces} pieces, and move them apart.
              Pieces that have little in common get more space between them. In the game, that space is open country,
              rivers and sea.
            </li>
            <li>
              Every piece gets enough land for its people and some more. About one plot in ten stays empty. Most of
              those become squares, parks and ponds.
            </li>
            <li>
              Everybody gets one plot of 16 by 16 metres, as close as possible to where they lay on the table. All plots
              are the same size, no matter how many followers somebody has.
            </li>
          </ol>
          <MoveMap />
          <p>
            The finished world is {numbers.widthKm} kilometres wide and {numbers.heightKm} kilometres long. To check it,
            we picked 1,000 accounts and measured how far away their 15 closest matches live.{' '}
            {Math.round(numbers.alikeWithin200m * 100)} percent of them are within 200 metres, so you can walk over and
            say hello.
          </p>
          <p>
            Hills, trees, streets and houses have nothing to do with your account. The game makes them up by fixed
            rules, which is why everybody sees the same tree in the same place.
          </p>
        </Part>

        <Part title="Where the names come from">
          <p>
            For every group we make a card. It lists the accounts that its members follow much more often than other
            people do, and the words that come up again and again in their public bios. An AI model reads the card and
            writes a name, a few tags and one sentence. These are words from four real cards. What would you have called
            them?
          </p>
          <NameCards />
          <p>
            Names are about what a group is into. They must not say anything about the health, religion, sexuality or
            political side of the people who live there. The tag &quot;after dark&quot; means that many people in a
            group follow accounts that post things for adults, and &quot;18+ art&quot; that they follow artists who draw
            such things. With more than a thousand groups, some names and tags are surely wrong. If yours is, please
            tell us with the feedback form in the help.
          </p>
        </Part>

        <Part title="What the map gets wrong">
          <ul>
            <li>
              It is a picture of November 2026. If you joined later, or follow other people now, it does not know. When
              we make a new map, gardens will move.
            </li>
            <li>
              It only sees follows. If you follow journalists but spend your evenings talking about knitting, you will
              live with the journalists.
            </li>
            <li>You may be into five different things, but you only have one garden, so four of them lose.</li>
            <li>
              Living somewhere does not mean you agree with your neighbours. You just follow some of the same people.
            </li>
          </ul>
        </Part>

        <Part title="If you do not want to be on it">
          <p>
            Sign in, open your account in the menu and press &quot;Take me off the map&quot;. Your name, your character
            and what you built disappear for everybody, and the next map is made without you. You can change your mind
            at any time.
          </p>
        </Part>

        <footer className="part part--last">
          <Button variant="primary" onClick={searchMap}>
            <Icon name="search" />
            Find a garden on the map
          </Button>
          <p className="about__source">
            Data: bluesky-follow-graph by the ArtaQuest Foundation,{' '}
            <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>
          </p>
        </footer>
      </article>
    </Panel>
  );
}
