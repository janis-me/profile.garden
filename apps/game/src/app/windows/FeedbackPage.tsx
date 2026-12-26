// Writing to the makers: a small form that opens a prepared mail in the player's mail program, and the address and a
// Bluesky profile for those who have none.
import { type SyntheticEvent, useCallback, useState } from 'react';
import { usePrefs } from '../../settings.ts';
import { Button } from '../../ui/Button.tsx';
import { Choice, type ChoiceOption } from '../../ui/Choice.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Hint, Message, Row, Section } from '../../ui/Panel.tsx';
import { TextArea } from '../../ui/TextArea.tsx';
import { Toggle } from '../../ui/Toggle.tsx';
import {
  FEEDBACK_MAIL,
  type FeedbackKind,
  feedbackLink,
  OWNER_PROFILE,
  technicalDetails,
  useFeedback,
} from '../feedback.ts';
import type { Game } from '../load.ts';
import type { FrameStats } from '../stats.ts';

const KINDS: readonly ChoiceOption<FeedbackKind>[] = [
  { value: 'idea', label: 'Idea' },
  { value: 'problem', label: 'Problem' },
  { value: 'other', label: 'Something else' },
];

const PLACEHOLDER: Readonly<Record<FeedbackKind, string>> = {
  idea: 'I wish I could ...',
  problem: 'I did this, and then ...',
  other: 'What I wanted to say ...',
};

export function FeedbackPage({ game, stats }: { game: Game; stats: FrameStats }) {
  const { kind, text, details, setKind, setText, setDetails } = useFeedback();
  const quality = usePrefs(s => s.quality);
  const viewDistance = usePrefs(s => s.viewDistance);
  const facts = technicalDetails(
    { quality, viewDistance },
    { backend: stats.backend, map: game.snapshot.manifest.snapshotVersion, browser: navigator.userAgent },
  );
  const link = feedbackLink(kind, text, kind === 'problem' && details ? facts : null);
  const send = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      if (link !== null) {
        location.href = link;
      }
    },
    [link],
  );
  return (
    <>
      <Section title="Write to us">
        <form className="form" onSubmit={send}>
          <Choice label="What is it about?" options={KINDS} value={kind} onChange={setKind} />
          <TextArea label="Your message" rows={5} value={text} placeholder={PLACEHOLDER[kind]} onChange={setText} />
          {kind === 'problem' ? (
            <Toggle label="Add technical details" hint={facts} checked={details} onChange={setDetails} />
          ) : null}
          {link === null ? <Message>This is too long for some mail programs. Please make it shorter.</Message> : null}
          <Button submit variant="primary" disabled={link === null || text.trim() === ''}>
            <Icon name="mail" />
            Open in your mail program
          </Button>
          <Hint>This opens a mail with your message in it. Nothing is sent until you send it there.</Hint>
        </form>
      </Section>
      <Section title="No mail program?">
        <p className="text">Write to {FEEDBACK_MAIL} from wherever you read your mail, or find us on Bluesky.</p>
        <Row>
          <CopyAddress />
          <a className="ui-button" href={OWNER_PROFILE} target="_blank" rel="noopener noreferrer">
            Open Bluesky
            <Icon name="next" scale={1} />
          </a>
        </Row>
      </Section>
    </>
  );
}

function CopyAddress() {
  const [answer, setAnswer] = useState('Copy the address');
  const copy = useCallback(() => {
    // the clipboard is missing on plain HTTP and may be refused; the address is there to be read either way
    Promise.resolve(navigator.clipboard?.writeText(FEEDBACK_MAIL) ?? Promise.reject(new Error('no clipboard'))).then(
      () => setAnswer('Copied'),
      () => setAnswer('Could not copy it'),
    );
  }, []);
  return (
    <Button onClick={copy}>
      <Icon name="copy" />
      {answer}
    </Button>
  );
}
