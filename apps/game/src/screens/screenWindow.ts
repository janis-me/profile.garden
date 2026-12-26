// What the screen window shows (ScreenWindow.tsx).
import type { Actor } from '@profile-garden/core';
import { create } from 'zustand';
import { useUi } from '../app/ui.ts';
import type { ScreenApp } from './Media.ts';

export interface ScreenOwner extends Actor {
  name: string;
}

export interface ShownScreen {
  app: ScreenApp;
  owner: ScreenOwner;
}

export const useShownScreen = create<{ shown: ShownScreen | null }>()(() => ({ shown: null }));

export function openScreen(shown: ShownScreen): void {
  useShownScreen.setState({ shown });
  useUi.getState().openWindow('screen');
}
