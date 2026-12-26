// Signing in and out. The page of the account's own server asks for the password, so the window says what the game may
// do with the account before it sends the player there.
import { hasOptOut } from '@profile-garden/core';
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '../../errorText.ts';
import { useStore } from '../../plot/store.ts';
import { forgetProfile, useProfile } from '../../profiles/useProfiles.ts';
import { Button } from '../../ui/Button.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Hint, Message, Panel, Row, Section } from '../../ui/Panel.tsx';
import type { Game } from '../load.ts';
import { useUi } from '../ui.ts';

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
      <Section title="What the game may do">
        <ul className="plain-list">
          <li>
            Save your plot, your likes, your markers, and whether you want to be on the map, in your own account. It can
            not post, follow or change anything else.
          </li>
          <li>Ask Bluesky whether a gardener takes your messages, and find your chat with them.</li>
        </ul>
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
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const submit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      const handle = input.current?.value.trim().replace(/^@/, '') ?? '';
      if (handle) {
        setBusy(true);
        void game.editor.signIn(handle).finally(() => setBusy(false));
      }
    },
    [game],
  );
  return (
    <Section title="Sign in">
      <p className="text">Use your Bluesky or other atproto account to edit your plot and to message gardeners.</p>
      <form className="ui-row ui-row--fill" onSubmit={submit}>
        <label className="ui-field" aria-busy={busy}>
          <Icon name="person" />
          <input
            ref={input}
            className="ui-field__input"
            placeholder="you.bsky.social"
            aria-label="Your handle"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <Button submit variant="primary" disabled={busy}>
          {busy ? 'One moment' : 'Sign in'}
        </Button>
      </form>
      <Hint>You enter your password on the page of your own server, never here.</Hint>
    </Section>
  );
}
