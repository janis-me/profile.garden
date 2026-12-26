// Whose work the game is made of: art, data, services and code, each with its licence and a link.
import { ASSETS, type AssetSource } from '@profile-garden/assets';
import { Panel, Section } from '../../ui/Panel.tsx';
import { ART, CODE, type Credit, SERVICES } from '../credits.ts';
import type { Game } from '../load.ts';
import { useUi } from '../ui.ts';

const back = () => useUi.getState().back();

const title = (id: string): string => `${id.charAt(0).toUpperCase()}${id.slice(1)}`;

/** One row per author, page or site, and licence: "Grass, Dirt and Rock textures", or the name of a pack of sounds. */
function assets(): Credit[] {
  const groups = new Map<string, [AssetSource, ...AssetSource[]]>();
  for (const a of ASSETS) {
    const key = `${a.kind} ${a.author} ${a.source} ${a.license}`;
    const group = groups.get(key);
    if (group) {
      group.push(a);
    } else {
      groups.set(key, [a]);
    }
  }
  return [...groups.values()].map(list => {
    const [first] = list;
    const from = list.map(a => a.sourceId).join(', ');
    const sound = first.kind === 'sound';
    return {
      name: sound ? first.source : `${NAMES.format(list.map(a => title(a.id)))} textures`,
      detail: `${sound ? 'Sounds' : from}, by ${first.author}`,
      license: first.license,
      url: sound || list.length === 1 ? first.url : new URL(first.url).origin,
    };
  });
}
const NAMES = new Intl.ListFormat('en');
const FILES = assets();

export function CreditsWindow({ game }: { game: Game }) {
  const { attribution } = game.snapshot.manifest;
  return (
    <Panel title="Credits" icon="star" onClose={back}>
      <Section title="Art and sounds">
        <Credits list={[...ART, ...FILES]} />
      </Section>
      <Section title="Data and services">
        {attribution.length > 0 ? (
          <ul className="plain-list">
            {attribution.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        <Credits list={SERVICES} />
      </Section>
      <Section title="Code">
        <Credits list={CODE} />
        {import.meta.env.PROD ? (
          <a className="ui-button" href={LICENSES} target="_blank" rel="noopener noreferrer">
            All licence texts
          </a>
        ) : null}
      </Section>
    </Panel>
  );
}

/** Written by the build (vite.config.ts), with the licence text of every bundled package. */
const LICENSES = `${import.meta.env.BASE_URL}licenses.md`;

function Credits({ list }: { list: readonly Credit[] }) {
  return (
    <ul className="credits">
      {list.map(c => (
        <li key={c.name}>
          <a className="credits__row" href={c.url} target="_blank" rel="noopener noreferrer">
            <span className="credits__name">{c.name}</span>
            <span className="credits__license">{c.license}</span>
            <span className="credits__detail">{c.detail}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
