import { type SyntheticEvent, useCallback, useRef, useState } from 'react';
import { Button } from '../../ui/Button.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Hint } from '../../ui/Panel.tsx';

/** Asks for the handle; `signIn` sends the player to their own server. */
export function SignInForm({ signIn }: { signIn: (handle: string) => Promise<unknown> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const submit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      const handle = input.current?.value.trim().replace(/^@/, '') ?? '';
      if (handle) {
        setBusy(true);
        void signIn(handle).finally(() => setBusy(false));
      }
    },
    [signIn],
  );
  return (
    <>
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
    </>
  );
}
