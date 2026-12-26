// Shows the picture that was just taken, and where it can go (targets.ts).
import { useCallback, useState } from 'react';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Message, Panel } from '../ui/Panel.tsx';
import { type Picture, usePhoto } from './store.ts';
import { type FormTarget, type QuickTarget, SHARE_TARGETS } from './targets.ts';

interface Answer {
  text: string;
  failed: boolean;
}

const back = () => useUi.getState().back();
const isForm = (t: QuickTarget | FormTarget): t is FormTarget => 'Form' in t;

export function ShareWindow({ game }: { game: Game }) {
  const picture = usePhoto(s => s.picture);
  const composing = usePhoto(s => s.composing);
  const [answer, setAnswer] = useState<Answer | null>(null);
  if (!picture) {
    return null;
  }
  const form = SHARE_TARGETS.filter(isForm).find(t => t.id === composing);
  return (
    <Panel title="Your picture" icon="camera" className="share" onClose={back}>
      {/* the form shows the picture itself, as it will look there */}
      {form ? null : <img className="share__picture" src={picture.url} alt="What the camera saw" />}
      <div className="ui-row">
        {SHARE_TARGETS.map(t =>
          isForm(t) ? (
            <FormButton key={t.id} target={t} pressed={t.id === composing} />
          ) : (
            <QuickButton key={t.id} target={t} picture={picture} onAnswer={setAnswer} />
          ),
        )}
      </div>
      {answer ? <Message tone={answer.failed ? 'error' : undefined}>{answer.text}</Message> : null}
      {form ? <form.Form key={picture.url} game={game} picture={picture} /> : null}
    </Panel>
  );
}

function FormButton({ target, pressed }: { target: FormTarget; pressed: boolean }) {
  const toggle = useCallback(
    () => usePhoto.getState().set({ composing: pressed ? null : target.id }),
    [target, pressed],
  );
  return (
    <Button pressed={pressed} aria-expanded={pressed} onClick={toggle}>
      <Icon name={target.icon} />
      {target.label}
    </Button>
  );
}

function QuickButton({
  target,
  picture,
  onAnswer,
}: {
  target: QuickTarget;
  picture: Picture;
  onAnswer: (answer: Answer | null) => void;
}) {
  const share = useCallback(() => {
    target.share(picture).then(
      text => onAnswer(text === null ? null : { text, failed: false }),
      (e: unknown) => onAnswer({ text: `That did not work: ${errorText(e)}`, failed: true }),
    );
  }, [target, picture, onAnswer]);
  return target.works(picture) ? (
    <Button onClick={share}>
      <Icon name={target.icon} />
      {target.label}
    </Button>
  ) : null;
}
