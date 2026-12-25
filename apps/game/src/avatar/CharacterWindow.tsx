// Choosing the character: the account's own from rpg.actor, or one of the game's gardeners. The choice applies at once.
import { useCallback } from 'react';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import { useStore } from '../plot/store.ts';
import { usePrefs } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Hint, Panel, Section } from '../ui/Panel.tsx';
import { Tile, Tiles } from '../ui/Tile.tsx';
import type { FigureStore } from './FigureStore.ts';
import { GARDENERS, type Gardener } from './gardeners.ts';
import { useGardener, useOwnFigure, usePlayerFigure } from './usePlayerFigure.ts';

const back = () => useUi.getState().back();
const signIn = () => useUi.getState().openWindow('account');
const chooseOwn = () => usePrefs.getState().setCharacter(null);

export function CharacterWindow({ game }: { game: Game }) {
  const did = useStore(game.editor.store, s => s.account?.did ?? null);
  const own = useOwnFigure(game.figures, did);
  const me = usePlayerFigure(game);
  return (
    <Panel title="Character" icon="person" onClose={back}>
      <div className="stage">{me ? <img key={me.figure.picture} src={me.figure.picture} alt="" /> : null}</div>
      <Section title="Yours">
        {own ? (
          <Tiles>
            <Tile image={own.picture} pixelated label="From rpg.actor" pressed={me?.own === true} onClick={chooseOwn} />
          </Tiles>
        ) : (
          <NoOwn signedIn={did !== null} />
        )}
      </Section>
      <Section title="Gardeners">
        <Tiles>
          {GARDENERS.map(g => (
            <GardenerTile key={g.id} gardener={g} figures={game.figures} chosen={!me?.own} />
          ))}
        </Tiles>
      </Section>
    </Panel>
  );
}

function NoOwn({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <p className="text">
        {signedIn
          ? 'Your account has no character yet. Make one on rpg.actor and it walks here too.'
          : 'If you have a character on rpg.actor, sign in to play as it.'}
      </p>
      <div className="ui-row">
        {signedIn ? null : (
          <Button variant="primary" onClick={signIn}>
            <Icon name="key" />
            Sign in
          </Button>
        )}
        <a className="ui-button" href="https://rpg.actor" target="_blank" rel="noopener noreferrer">
          Open rpg.actor
          <Icon name="next" scale={1} />
        </a>
      </div>
      <Hint>Gardeners with a character walk around in their own plots. Say hello when you meet one.</Hint>
    </>
  );
}

function GardenerTile({ gardener, figures, chosen }: { gardener: Gardener; figures: FigureStore; chosen: boolean }) {
  const figure = useGardener(figures, gardener.id);
  const choice = usePrefs(s => s.character) ?? GARDENERS[0]?.id;
  const choose = useCallback(() => usePrefs.getState().setCharacter(gardener.id), [gardener.id]);
  return (
    <Tile
      image={figure?.picture}
      pixelated
      label={gardener.name}
      pressed={chosen && choice === gardener.id}
      onClick={choose}
    />
  );
}
