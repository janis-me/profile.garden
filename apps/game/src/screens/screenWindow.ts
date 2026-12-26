// What the screen window shows (ScreenWindow.tsx).
import type { Actor } from '@profile-garden/core';
import { create } from 'zustand';
import { useUi } from '../app/ui.ts';
import type { ScreenApp } from './Media.ts';

export interface ScreenOwner extends Actor {
  name: string;
}

export interface OwnersScreen {
  app: ScreenApp;
  owner: ScreenOwner;
}

/** A plot's screen, or the public one with the streamer it shows first. */
type ShownScreen = OwnersScreen | { public: true; first: string | null };

export const useShownScreen = create<{ shown: ShownScreen | null }>()(() => ({ shown: null }));

function open(shown: ShownScreen): void {
  useShownScreen.setState({ shown });
  useUi.getState().openWindow('screen');
}

export const openScreen = (shown: OwnersScreen): void => open(shown);
export const openPublicScreen = (first: string | null): void => open({ public: true, first });
