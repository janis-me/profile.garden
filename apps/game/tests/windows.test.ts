import { describe, expect, it } from 'vitest';
import { besideHub, pushWindow, toggleWindow, visibleWindows, type WindowStack } from '../src/app/windowStack.ts';
import { ICON_SIZE, ICONS, iconPath } from '../src/ui/icons.ts';

describe('window stack', () => {
  it('opens a window on top, and one that is open already only once', () => {
    expect(pushWindow([], 'hub')).toEqual(['hub']);
    expect(pushWindow(['character'], 'account')).toEqual(['character', 'account']);
    expect(pushWindow(['hub', 'character', 'account'], 'character')).toEqual(['hub', 'character']);
  });

  it('toggles a window by its key: from the game, beside the hub, and closed again', () => {
    expect(toggleWindow([], 'character')).toEqual(['character']);
    expect(toggleWindow(['character'], 'character')).toEqual([]);
    expect(toggleWindow(['hub', 'settings'], 'character')).toEqual(['hub', 'character']);
    expect(toggleWindow(['hub', 'character'], 'character')).toEqual(['hub']);
  });

  it('shows the hub beside the window opened from it, but gives the map the whole screen', () => {
    const cases: [WindowStack, string[]][] = [
      [[], []],
      [['hub'], ['hub']],
      [besideHub('settings'), ['hub', 'settings']],
      [
        ['hub', 'character', 'account'],
        ['hub', 'account'],
      ],
      [besideHub('map'), ['map']],
      [toggleWindow(['hub', 'settings'], 'map'), ['map']],
      [['character'], ['character']],
    ];
    for (const [stack, shown] of cases) {
      expect(visibleWindows(stack)).toEqual(shown);
    }
  });
});

describe('icons', () => {
  it('are all drawn on the same grid', () => {
    for (const [name, drawing] of Object.entries(ICONS)) {
      const rows = drawing.trim().split('\n');
      expect(rows.length, name).toBe(ICON_SIZE);
      for (const row of rows) {
        expect(row, name).toMatch(/^[.#+]{12}$/);
      }
    }
  });

  it('become one rectangle per run', () => {
    expect(iconPath('minus', '#')).toBe('M1 5h10v1h-10zM1 6h10v1h-10z');
    expect(iconPath('minus', '+')).toBe('');
  });
});
