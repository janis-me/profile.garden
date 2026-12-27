// Signing in and out. The page of the account's own server asks for the password, so the window says what the game may
// do with the account before it sends the player there.
import { hasOptOut } from '@profile-garden/core';
import { useCallback, useEffect, useState } from 'react';
import { errorText } from '../../errorText.ts';
import { useStore } from '../../plot/store.ts';
import { forgetProfile, useProfile } from '../../profiles/useProfiles.ts';
import { Button } from '../../ui/Button.tsx';
import { Hint, Message, Panel, Row, Section } from '../../ui/Panel.tsx';
import type { Game } from '../load.ts';
import { useUi } from '../ui.ts';
import { SignInForm } from './SignInForm.tsx';

const back = () => useUi.getState().back();

export function AccountWindow({ game }: { game: Game }) {
  const { editor } = game;
  const account = useStore(editor.store, s => s.account);
  const message = useStore(editor.store, s => s.message);
  const profile = useProfile(game, account?.did ?? null);
  const signOut = useCallback(() => void editor.signOut(), [editor]);
  return (
    <Panel title="Account" icon="key" onClose={back}>
      {account ? (
        <Section title={profile?.displayName || 'Signed in'}>
          <Hint>{profile ? `@${profile.handle}` : account.did}</Hint>
          <Row>
            <Button onClick={signOut}>Sign out</Button>
          </Row>
        </Section>
      ) : (
        <SignIn game={game} />
      )}
      {message === null ? null : <Message>{message}</Message>}
      {account ? <OptOut key={account.did} game={game} did={account.did} /> : null}
      <Section title="profile.garden may:">
        <ul className="plain-list">
          <li>Save what you build on your plot</li>
          <li>Save the gardens you like and the markers you put on the map</li>
          <li>Save that you want to be off the map</li>
          <li>Check whether a gardener takes chat messages from you, when you stand next to them</li>
          <li>Open your Bluesky chat with them, or start an empty one, when you press Message</li>
          {account?.mayPost ? (
            <li>Post a picture on Bluesky, when you press Post. Sign out and in again to take this back.</li>
          ) : null}
        </ul>
        <Hint>
          Everything it saves is a public record in your own account.{' '}
          {account?.mayPost
            ? 'It can not send messages, follow anybody or change anything else.'
            : 'It can not post, send messages, follow anybody or change anything else.'}
        </Hint>
      </Section>
    </Panel>
  );
}

/** Taking the account off the map and putting it back. */
function OptOut({ game, did }: { game: Game; did: string }) {
  const { editor, locate, profiles } = game;
  const [out, setOut] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    hasOptOut(did, locate).then(
      o => current && setOut(o),
      (e: unknown) => current && setError(`Could not read your choice: ${errorText(e)}`),
    );
    return () => {
      current = false;
    };
  }, [did, locate]);
  const change = useCallback(() => {
    setBusy(true);
    setError(null);
    editor
      .setOptOut(!out)
      .then(
        () => {
          profiles.forget(did);
          forgetProfile(did);
          setOut(!out);
        },
        (e: unknown) => setError(`Could not save your choice: ${errorText(e)}`),
      )
      .finally(() => setBusy(false));
  }, [editor, profiles, did, out]);
  return (
    <Section title={out ? 'You are off the map' : 'Leave the map'}>
      <p className="text">
        {out
          ? 'Nobody sees your name, your character or what you made of your plot. A garden without a name stays until the next map is made, which leaves you out.'
          : 'Hides your name, your character and what you made of your plot from everybody here. The next map is made without you.'}
      </p>
      <Row>
        <Button onClick={change} disabled={busy || out === null}>
          {out ? 'Put me back' : 'Take me off the map'}
        </Button>
      </Row>
      {error === null ? null : <Message tone="error">{error}</Message>}
      <Hint>The choice is a small public record in your own account, and it can be undone at any time.</Hint>
    </Section>
  );
}

function SignIn({ game }: { game: Game }) {
  const signIn = useCallback((handle: string) => game.editor.signIn(handle), [game]);
  return (
    <Section title="Sign in">
      <p className="text">Use your atproto account (bsky etc.) to edit your plot, like others and more.</p>
      <SignInForm signIn={signIn} />
    </Section>
  );
}
