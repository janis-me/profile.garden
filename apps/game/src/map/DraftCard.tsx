// The form for a marker that is being placed or changed. A click on the map puts it somewhere else (MapOverlay.tsx).
import type { MarkerLook } from '@profile-garden/core';
import { type ChangeEvent, type SyntheticEvent, useCallback, useMemo, useState } from 'react';
import { notify } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { KEYS } from '../player/keys.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../ui/icons.ts';
import { Hint, Kbd } from '../ui/Panel.tsx';
import { Swatch } from '../ui/Swatch.tsx';
import { useTouch } from '../ui/touch.ts';
import { useCardKeys } from './cardKeys.ts';
import { type Draft, useFlight } from './flight.ts';
import { MARKER_COLOURS, MARKER_ICONS, SIGN_COLOURS, type SignColour } from './markerLook.ts';
import type { Marks } from './marks.ts';

/** As the record allows (lexicons/garden/profile/marker.json). */
const LONGEST_NAME = 50;

const cancel = () => useFlight.getState().select(null);

interface ChoiceProps {
  label: string;
  pressed: boolean;
  onChange: (part: Partial<MarkerLook>) => void;
}

function IconChoice({ value, label, pressed, onChange }: ChoiceProps & { value: IconName }) {
  const click = useCallback(() => onChange({ icon: value }), [onChange, value]);
  return (
    <Button size="small" iconOnly pressed={pressed} aria-label={label} title={label} onClick={click}>
      <Icon name={value} />
    </Button>
  );
}

function ColourChoice({
  value,
  colour,
  label,
  pressed,
  onChange,
}: ChoiceProps & { value: string; colour: SignColour }) {
  const click = useCallback(() => onChange({ color: value }), [onChange, value]);
  return <Swatch color={SIGN_COLOURS[colour]} label={label} pressed={pressed} onClick={click} />;
}

/** Saves the draft and then shows the marker, unless the player chose something else meanwhile. */
async function save(marks: Marks, draft: Draft): Promise<void> {
  try {
    const rkey = await marks.saveDraft(draft);
    const { selection, select } = useFlight.getState();
    if (rkey !== null && selection === draft) {
      const { x, z, garden } = draft;
      select({ kind: 'marker', rkey, garden, x, z });
    }
  } catch (e) {
    notify(`Could not save the marker: ${errorText(e)}`);
  }
}

export function DraftCard({ marks, draft }: { marks: Marks; draft: Draft }) {
  const { rkey, look } = draft;
  const touch = useTouch();
  const [busy, setBusy] = useState(false);
  const change = useCallback(
    (part: Partial<MarkerLook>) => useFlight.getState().select({ ...draft, look: { ...draft.look, ...part } }),
    [draft],
  );
  const rename = useCallback((e: ChangeEvent<HTMLInputElement>) => change({ name: e.currentTarget.value }), [change]);
  const submit = useCallback(() => {
    if (!busy) {
      setBusy(true);
      void save(marks, draft).finally(() => setBusy(false));
    }
  }, [marks, draft, busy]);
  const onSubmit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      submit();
    },
    [submit],
  );
  const remove = useCallback(() => {
    if (rkey !== null) {
      marks.removeMarker(rkey);
      cancel();
    }
  }, [marks, rkey]);
  useCardKeys(useMemo(() => ({ [KEYS.primary]: submit, [KEYS.secondary]: cancel }), [submit]));
  return (
    <form className="ui-panel map-card marker-form" aria-label="Marker" onSubmit={onSubmit}>
      <label className="ui-field">
        <Icon name="pencil" />
        <input
          className="ui-field__input"
          value={look.name}
          maxLength={LONGEST_NAME}
          placeholder="A name, if you like"
          aria-label="Name of the marker"
          autoComplete="off"
          enterKeyHint="done"
          onChange={rename}
        />
      </label>
      <div className="marker-form__looks">
        <fieldset className="ui-choice" aria-label="Picture">
          {MARKER_ICONS.map(i => (
            <IconChoice key={i.value} {...i} pressed={look.icon === i.value} onChange={change} />
          ))}
        </fieldset>
        <fieldset className="ui-choice" aria-label="Colour">
          {MARKER_COLOURS.map(c => (
            <ColourChoice key={c.value} {...c} pressed={look.color === c.value} onChange={change} />
          ))}
        </fieldset>
      </div>
      <Hint>
        {touch ? 'Tap' : 'Click'} the map to put it somewhere else. Markers are saved in your own account, where anyone
        can see them.
      </Hint>
      <div className="marker-form__actions">
        <Button submit variant="primary" disabled={busy}>
          <Kbd>E</Kbd>
          Save
        </Button>
        <Button onClick={cancel}>
          <Kbd>F</Kbd>
          Cancel
        </Button>
        {rkey === null ? null : (
          <Button variant="danger" iconOnly aria-label="Remove marker" title="Remove marker" onClick={remove}>
            <Icon name="trash" />
          </Button>
        )}
      </div>
    </form>
  );
}
