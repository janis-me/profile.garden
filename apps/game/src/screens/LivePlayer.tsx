// A live stream: its picture and what the streamer warns about, and the app's own player in a frame once the visitor
// presses play. Nothing of the app's page loads before that.
import { useCallback, useState } from 'react';
import { Icon } from '../ui/Icon.tsx';
import { Hint, Message } from '../ui/Panel.tsx';
import type { Broadcast } from './Media.ts';
import { OutLink } from './parts.tsx';

const LIST = new Intl.ListFormat('en');

export function LivePlayer({
  broadcast: { app, stream, details },
  playing: startPlaying = false,
  onPlay,
}: {
  broadcast: Broadcast;
  /** The visitor is watching already and switched to this stream; one with a warning still waits for a press. */
  playing?: boolean;
  onPlay?: () => void;
}) {
  const { warnings, picture } = details;
  const [playing, setPlaying] = useState(startPlaying && warnings.length === 0);
  const adult = warnings.some(w => w.level === 'adult');
  const play = useCallback(() => {
    setPlaying(true);
    onPlay?.();
  }, [onPlay]);
  const name = `@${stream.handle}`;
  return (
    <div className="player">
      <div className="player__view">
        {playing ? (
          <iframe
            title={`Live stream of ${name}`}
            src={app.live.player(stream)}
            allow="autoplay; fullscreen; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-popups"
            referrerPolicy="strict-origin"
          />
        ) : (
          <>
            {picture && warnings.length === 0 ? <img src={picture} alt="" referrerPolicy="no-referrer" /> : null}
            {adult ? null : (
              <button type="button" className="player__play" onClick={play}>
                <span className="player__button">
                  <Icon name="play" scale={3} />
                </span>
                <span className="player__label">Watch {name}</span>
              </button>
            )}
          </>
        )}
      </div>
      {warnings.length > 0 ? (
        <Message>
          {adult
            ? 'This stream is for adults, so it does not play here.'
            : `The streamer warns about ${LIST.format(warnings.map(w => w.label))}.`}
        </Message>
      ) : null}
      <div className="player__about">
        <div className="player__text">
          <h3 className="feed__title">{stream.title || 'A live stream'}</h3>
          <Hint>
            {name}, {stream.viewers === 1 ? '1 viewer' : `${stream.viewers} viewers`}
          </Hint>
        </div>
        <OutLink href={app.url(stream)}>Open on {app.name}</OutLink>
      </div>
    </div>
  );
}

/** Holds the place of the player while it is not known who is live. */
export function PlayerPlaceholder() {
  return (
    <div className="player" aria-busy="true">
      <div className="player__view" />
    </div>
  );
}
