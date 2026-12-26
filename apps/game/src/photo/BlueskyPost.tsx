// Writing a post with the picture. The permission to post is asked for here, the first time only; without it the post
// can be started on Bluesky itself, where the player adds the saved picture.
import { ClientResponseError } from '@atcute/client';
import {
  composeUrl,
  graphemes,
  MAX_IMAGE_BYTES,
  MAX_POST_GRAPHEMES,
  postPicture,
  postUrl,
  splitLinks,
} from '@profile-garden/core';
import { useCallback, useState } from 'react';
import type { Game } from '../app/load.ts';
import { SignInForm } from '../app/windows/SignInForm.tsx';
import { errorText } from '../errorText.ts';
import { type Account, ensureSession } from '../plot/auth.ts';
import { useStore } from '../plot/store.ts';
import { useProfile } from '../profiles/useProfiles.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Hint, Message, Row, Section } from '../ui/Panel.tsx';
import { TextArea } from '../ui/TextArea.tsx';
import { within } from './image.ts';
import { forgetPending, keepPending } from './pending.ts';
import { type Picture, usePhoto } from './store.ts';

const setText = (text: string) => usePhoto.getState().set({ text });
const setAlt = (alt: string) => usePhoto.getState().set({ alt });

export function BlueskyPost({ game, picture }: { game: Game; picture: Picture }) {
  const account = useStore(game.editor.store, s => s.account);
  const text = usePhoto(s => s.text);
  const alt = usePhoto(s => s.alt);
  const posted = usePhoto(s => s.posted);
  const [posting, setPosting] = useState(false);
  if (posted !== null) {
    return (
      <>
        <img className="share__picture" src={picture.url} alt={alt} />
        <Message>Your post is on Bluesky.</Message>
        <Row>
          <a className="ui-button" href={posted} target="_blank" rel="noopener noreferrer">
            Open post
            <Icon name="next" scale={1} />
          </a>
        </Row>
      </>
    );
  }
  const left = MAX_POST_GRAPHEMES - graphemes(text);
  const write = (
    <TextArea
      label="Your post"
      aside={
        <span className="share__left" data-over={left < 0 || undefined}>
          {left}
        </span>
      }
      rows={2}
      value={text}
      disabled={posting}
      onChange={setText}
    />
  );
  if (!account?.mayPost) {
    return (
      <>
        <img className="share__picture" src={picture.url} alt={alt} />
        {write}
        <Permission game={game} account={account} />
      </>
    );
  }
  return (
    <>
      {write}
      <TextArea label="Description of the picture" rows={3} value={alt} disabled={posting} onChange={setAlt} />
      <Preview game={game} did={account.did} picture={picture} text={text} alt={alt} />
      <Post account={account} picture={picture} ready={left >= 0} posting={posting} onPosting={setPosting} />
    </>
  );
}

/** The post as others will see it. */
function Preview({
  game,
  did,
  picture,
  text,
  alt,
}: {
  game: Game;
  did: string;
  picture: Picture;
  text: string;
  alt: string;
}) {
  const profile = useProfile(game, did);
  return (
    <article className="share__post" aria-label="Preview of your post">
      <header className="share__author">
        <AvatarPicture url={profile?.avatar} />
        <span>{profile?.displayName || 'You'}</span>
        <span className="share__handle">{profile ? `@${profile.handle}` : null}</span>
      </header>
      <p className="share__text">
        {splitLinks(text).map(part =>
          part.link ? (
            <span key={part.start} className="share__link">
              {part.text}
            </span>
          ) : (
            part.text
          ),
        )}
      </p>
      <img className="share__picture" src={picture.url} alt={alt} />
    </article>
  );
}

const whyNot = (e: unknown): string =>
  e instanceof ClientResponseError && e.status === 403
    ? 'Your server did not let the game post. Sign out of the game and allow it again.'
    : `The post did not go out: ${errorText(e)}`;

/** The end of the form may be below the edge of the window. */
const bringIntoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

function Post({
  account,
  picture,
  ready,
  posting,
  onPosting,
}: {
  account: Account;
  picture: Picture;
  ready: boolean;
  posting: boolean;
  onPosting: (posting: boolean) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const post = useCallback(() => {
    const send = async () => {
      const { text, alt } = usePhoto.getState();
      const image = await within(picture.blob, MAX_IMAGE_BYTES);
      await ensureSession(account);
      const { width, height } = picture;
      return postPicture(account.client, account.did, { text, alt, image, width, height });
    };
    setError(null);
    onPosting(true);
    send()
      .then(
        uri => usePhoto.getState().setPosted(picture, postUrl(uri)),
        (e: unknown) => setError(whyNot(e)),
      )
      .finally(() => onPosting(false));
  }, [account, picture, onPosting]);
  return (
    <>
      {error === null ? null : (
        <div ref={bringIntoView}>
          <Message tone="error">{error}</Message>
        </div>
      )}
      <Button variant="primary" disabled={!ready || posting} onClick={post}>
        <Icon name="cloud" />
        {posting ? 'Posting' : 'Post for everyone to see'}
      </Button>
      <Hint>This makes a public post in your account.</Hint>
    </>
  );
}

/** For players who are signed out, or have not let the game post yet. */
function Permission({ game, account }: { game: Game; account: Account | null }) {
  const { editor } = game;
  const asked = usePhoto(s => s.asked);
  const text = usePhoto(s => s.text);
  const message = useStore(editor.store, s => s.message);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = useCallback(
    async (who: string) => {
      setBusy(true);
      setError(null);
      try {
        await keepPending();
        if (!(await editor.signIn(who, true))) {
          setBusy(false);
          setError(editor.store.get().message);
          await forgetPending();
        }
      } catch (e) {
        setBusy(false);
        setError(`Your picture could not be kept for the way back, so save it first: ${errorText(e)}`);
      }
    },
    [editor],
  );
  const did = account?.did;
  const allow = useCallback(() => void (did && ask(did)), [ask, did]);
  return (
    <>
      <Section title={account ? 'Let the game post this' : 'Sign in to post this'}>
        {asked ? (
          <Message>The game may not post yet.{account || message === null ? '' : ` (${message})`}</Message>
        ) : null}
        <p className="text">
          Your server asks you whether the game may post for you. It posts only when you press Post, and you come back
          here with your picture.
        </p>
        {account ? (
          <Row>
            <Button variant="primary" disabled={busy} onClick={allow}>
              <Icon name="key" />
              {busy ? 'One moment' : 'Allow it'}
            </Button>
          </Row>
        ) : (
          <SignInForm signIn={ask} />
        )}
        {error === null ? null : <Message tone="error">{error}</Message>}
      </Section>
      <Section title="Or post it yourself">
        <p className="text">Save the picture, open Bluesky with your text, and add the picture there.</p>
        <Row>
          <a className="ui-button" href={composeUrl(text)} target="_blank" rel="noopener noreferrer">
            Open Bluesky
            <Icon name="next" scale={1} />
          </a>
        </Row>
      </Section>
    </>
  );
}
