// Four real neighbourhoods: the words from their bios, and the name that came out of it.
import { useCallback, useState } from 'react';
import { Button } from '../ui/Button.tsx';

interface NameCard {
  name: string;
  sentence: string;
  words: readonly string[];
}

/** From build 2026-12, some of the words on each card (packages/map cards.py). */
const CARDS: readonly NameCard[] = [
  {
    name: 'Bird Hide',
    sentence: 'Birders who get up before the birds.',
    words: ['birder', 'wildlife', 'moths', 'patch', 'naturalist', 'butterflies'],
  },
  {
    name: 'Meeple Market',
    sentence: 'Designers and reviewers of board games.',
    words: ['board', 'tabletop', 'game', 'designer', 'publisher', 'rpg'],
  },
  {
    name: 'Tram Stop',
    sentence: 'People who want fewer parking lots.',
    words: ['transit', 'housing', 'cities', 'bike', 'urbanist', 'transportation'],
  },
  {
    name: 'Observatory',
    sentence: 'Astronomers and space fans.',
    words: ['astronomer', 'physics', 'exoplanets', 'planetary', 'space', 'math'],
  },
];

export function NameCards() {
  return (
    <figure className="name-cards">
      {CARDS.map(card => (
        <Card key={card.name} card={card} />
      ))}
    </figure>
  );
}

function Card({ card: { name, sentence, words } }: { card: NameCard }) {
  const [shown, setShown] = useState(false);
  const show = useCallback(() => setShown(true), []);
  return (
    <div className="name-card">
      <ul className="name-card__words">
        {words.map(w => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <div className="name-card__answer" aria-live="polite">
        {shown ? (
          <>
            <strong className="name-card__name">{name}</strong>
            <span>{sentence}</span>
          </>
        ) : (
          <Button onClick={show}>Show the name</Button>
        )}
      </div>
    </div>
  );
}
