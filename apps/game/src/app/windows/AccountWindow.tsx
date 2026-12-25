// Signing in and out. The page of the account's own server asks for the password, so the window says what the game may
// do with the account before it sends the player there.
import { type SyntheticEvent, useCallback, useRef, useState } from 'react';
import { useStore } from '../../plot/store.ts';
import { useAccountProfile } from '../../profiles/accountProfile.ts';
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
  const profile = useAccountProfile(game.client, account?.did ?? null);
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
      <Section title="What the game may do">
        <ul className="plain-list">
          <li>Save your plot in your own account. It can not post, follow or change anything else.</li>
          <li>Look up your chat with a gardener when you want to message them.</li>
        </ul>
      </Section>
    </Panel>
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
