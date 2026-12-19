import { type KeyboardEvent, type ReactNode, useCallback } from 'react';

export interface Tab<T extends string> {
  id: T;
  label: string;
}

/** A row of tabs (ARIA tablist); arrow keys move between them. The panel is `TabPanel` with the same `id`. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: readonly Tab<T>[];
  value: T;
  onChange: (id: T) => void;
}) {
  const key = useCallback(
    (e: KeyboardEvent) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step === undefined) {
        return;
      }
      e.preventDefault();
      const i = tabs.findIndex(t => t.id === value);
      const next = tabs[(i + step + tabs.length) % tabs.length];
      if (next) {
        onChange(next.id);
      }
    },
    [tabs, value, onChange],
  );
  return (
    <div className="ui-tabs" role="tablist" aria-label={label} onKeyDown={key}>
      {tabs.map(t => (
        <TabButton key={t.id} tab={t} selected={t.id === value} onChange={onChange} />
      ))}
    </div>
  );
}

function TabButton<T extends string>({
  tab,
  selected,
  onChange,
}: {
  tab: Tab<T>;
  selected: boolean;
  onChange: (id: T) => void;
}) {
  const click = useCallback(() => onChange(tab.id), [onChange, tab.id]);
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${tab.id}`}
      aria-selected={selected}
      aria-controls={`panel-${tab.id}`}
      tabIndex={selected ? 0 : -1}
      className="ui-tab"
      onClick={click}
    >
      {tab.label}
    </button>
  );
}

export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="ui-tabpanel" role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`}>
      {children}
    </div>
  );
}
