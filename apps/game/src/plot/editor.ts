// The plot editor: the signed-in account, its plot cell, and the edit session (draft, undo history, selection, tool,
// saving). UI components read the store; the scene and the panel call the methods.
import {
  cellToWorld,
  emptyPlot,
  fetchPlot,
  type P2,
  type PdsLocator,
  type PlotRecord,
  plotFront,
  RecordConflictError,
  saveOptOut,
  savePlot,
} from '@profile-garden/core';
import { notify } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import type { PlayerState } from '../player/state.ts';
import type { OptOuts } from '../profiles/OptOuts.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { findPlot, type Snapshot } from '../snapshot/snapshot.ts';
import {
  type Account,
  ensureSession,
  restoreAccount,
  SessionEndedError,
  signIn,
  signInBlocker,
  signOut,
} from './auth.ts';
import { decorationById, SCREEN } from './catalog.ts';
import { addDecoration, type Draft, forSaving, moveItem, removeItem, rotateItem } from './draft.ts';
import { cellCentre, layout, MAX_ITEMS } from './grid.ts';
import type { PlotLayer } from './PlotLayer.ts';
import { Store } from './store.ts';

/** Selecting and moving items, or placing one kind; the place tool keeps the rotation the next item gets. */
export type Tool = { type: 'select' } | { type: 'place'; kind: string; rotation: number };

export interface EditorState {
  account: Account | null;
  /** The account's plot cell in this map; null if it has none or nobody is signed in. */
  home: { cx: number; cz: number } | null;
  phase: 'off' | 'loading' | 'editing' | 'saving' | 'conflict';
  /** The stored record the draft started from; cid null if there was none. */
  base: { cid: string | null; record: PlotRecord | null };
  /** The draft as it was when editing started or after the last save. */
  saved: Draft;
  draft: Draft;
  past: Draft[];
  future: Draft[];
  /** Index into draft.items. */
  selection: number | null;
  tool: Tool;
  /** Terrace height of the plot being edited. */
  terraceY: number;
  /** A status line for the panel or HUD. */
  message: string | null;
}

const HISTORY = 100;
/** Rotation step (degrees) of Q/E and the turn buttons. */
export const TURN = 45;

export interface EditorDeps {
  snapshot: Snapshot;
  player: PlayerState;
  layer: PlotLayer;
  locate: PdsLocator;
  optOuts: OptOuts;
}

export class PlotEditor {
  public readonly store: Store<EditorState>;
  private readonly deps: EditorDeps;
  /** The layout of the draft it was computed for. */
  private laidOut: { draft: Draft; result: ReturnType<typeof layout> } | null = null;

  public constructor(deps: EditorDeps) {
    this.deps = deps;
    const empty = emptyPlot();
    this.store = new Store<EditorState>({
      account: null,
      home: null,
      phase: 'off',
      base: { cid: null, record: null },
      saved: empty,
      draft: empty,
      past: [],
      future: [],
      selection: null,
      tool: { type: 'select' },
      terraceY: 0,
      message: null,
    });
  }

  private get s(): EditorState {
    return this.store.get();
  }

  /** Picks up a stored session or finishes a sign-in redirect. */
  public async init(): Promise<void> {
    try {
      const account = await restoreAccount();
      if (account) {
        await this.adoptAccount(account);
      }
    } catch (e) {
      if (e instanceof SessionEndedError) {
        this.endSession(e);
      } else {
        this.store.set({ message: `sign-in failed: ${errorText(e)}` });
      }
    }
  }

  /** The player is signed out without having asked for it, so they are told why. */
  public endSession(e: SessionEndedError): void {
    this.store.set({ account: null, message: e.message });
    notify(e.message);
  }

  /** Whether the page is on its way to the sign-in; if not, `message` says why. `posting`: also to post pictures. */
  public async signIn(handle: string, posting = false): Promise<boolean> {
    const blocked = signInBlocker();
    if (blocked) {
      this.store.set({ message: blocked });
      return false;
    }
    try {
      await signIn(handle, posting);
      return true;
    } catch (e) {
      this.store.set({ message: `sign-in failed: ${errorText(e)}` });
      return false;
    }
  }

  public async signOut(): Promise<void> {
    const { account, phase } = this.s;
    if (phase === 'saving') {
      // the save sets the state of the editor when it is done, so it needs the account and the plot until then
      return;
    }
    if (phase !== 'off') {
      this.close(true);
    }
    if (account) {
      await signOut(account);
    }
    this.store.set({ account: null, home: null, message: null });
  }

  private async adoptAccount(account: Account): Promise<void> {
    this.store.set({ account });
    const home = await findPlot(this.deps.snapshot, account.did);
    this.store.set({ home, message: home ? null : 'Your account has no plot in this map yet' });
    await this.showPublished();
  }

  /** Shows the account's saved plot in the world, or the generated garden while the account is opted out. */
  private async showPublished(): Promise<void> {
    const { account, home } = this.s;
    if (account && home) {
      // the relay listing can lag behind a fresh save, so the own record is read directly
      const stored = (await this.deps.optOuts.hides(account.did))
        ? null
        : await fetchPlot(account.did, this.deps.locate);
      this.deps.layer.setPublished(home.cx, home.cz, stored?.record ?? null);
    }
  }

  /** Takes the account out of the game, or puts it back. Throws if its server did not take the change. */
  public async setOptOut(out: boolean): Promise<void> {
    const { account } = this.s;
    if (!account) {
      return;
    }
    await ensureSession(account);
    await saveOptOut(account.client, account.did, out);
    this.deps.optOuts.set(account.did, out);
    await this.showPublished();
  }

  /** Starts editing the account's plot: reads the stored record and moves the view there. */
  public async open(): Promise<void> {
    const { account, home, phase } = this.s;
    if (!(account && home) || phase !== 'off') {
      return;
    }
    this.store.set({ phase: 'loading', message: null });
    try {
      const stored = await fetchPlot(account.did, this.deps.locate);
      // an invalid stored record cannot be edited in place; editing starts over and replaces it on save
      const draft = stored?.record ?? emptyPlot();
      const { seed } = this.deps.snapshot.manifest;
      const centre = cellToWorld(seed, home.cx, home.cz, { x: 0, z: 0 });
      const terraceY = await groundAt(this.deps.snapshot, centre.x, centre.z);
      // the player left (or signed out) while the plot was loading
      if (this.s.phase !== 'loading') {
        return;
      }
      const { player } = this.deps;
      player.x = centre.x;
      player.y = terraceY;
      player.z = centre.z;
      this.store.set({
        phase: 'editing',
        base: { cid: stored?.cid ?? null, record: stored?.record ?? null },
        saved: draft,
        draft,
        past: [],
        future: [],
        selection: null,
        tool: { type: 'select' },
        terraceY,
        message: stored && !stored.record ? 'The stored plot was invalid; saving replaces it' : null,
      });
      this.deps.layer.setPreview(home.cx, home.cz, draft);
    } catch (e) {
      if (this.s.phase === 'loading') {
        this.store.set({ phase: 'off', message: `could not load your plot: ${errorText(e)}` });
      }
    }
  }

  public get dirty(): boolean {
    return this.s.draft !== this.s.saved;
  }

  /**
   * Applies an edit to the draft. With `merge`, it replaces the last history step instead of adding one (a drag is
   * one step).
   */
  public edit(f: (d: Draft) => Draft, merge = false): void {
    const { draft, past, phase, home } = this.s;
    if (phase !== 'editing' || !home) {
      return;
    }
    const next = f(draft);
    if (next === draft) {
      return;
    }
    this.store.set({ draft: next, past: merge ? past : [...past, draft].slice(-HISTORY), future: [] });
    this.deps.layer.setPreview(home.cx, home.cz, next);
  }

  public undo(): void {
    const { past, future, draft, home, phase } = this.s;
    const prev = past.at(-1);
    if (!(prev && home) || phase !== 'editing') {
      return;
    }
    this.store.set({ draft: prev, past: past.slice(0, -1), future: [draft, ...future], selection: null });
    this.deps.layer.setPreview(home.cx, home.cz, prev);
  }

  public redo(): void {
    const { past, future, draft, home, phase } = this.s;
    const next = future[0];
    if (!(next && home) || phase !== 'editing') {
      return;
    }
    this.store.set({ draft: next, past: [...past, draft], future: future.slice(1), selection: null });
    this.deps.layer.setPreview(home.cx, home.cz, next);
  }

  /** Where the draft's items stand by the grid rules (cached per draft). */
  public layout(): ReturnType<typeof layout> {
    const { draft } = this.s;
    if (this.laidOut?.draft !== draft) {
      this.laidOut = { draft, result: layout(draft) };
    }
    return this.laidOut.result;
  }

  /** Whether the place tool's item fits at grid cell (i, j). */
  public canPlace(i: number, j: number): boolean {
    const { tool, draft } = this.s;
    const deco = tool.type === 'place' ? decorationById.get(tool.kind) : undefined;
    return (
      Boolean(deco) &&
      (draft.items?.length ?? 0) < MAX_ITEMS &&
      this.layout().occupancy.fits(i, j, deco?.footprint ?? 0)
    );
  }

  /** Places the place tool's item at grid cell (i, j), if it fits. */
  public place(i: number, j: number): boolean {
    const { tool } = this.s;
    if (tool.type !== 'place' || !this.canPlace(i, j)) {
      return false;
    }
    this.edit(d => addDecoration(d, tool.kind, cellCentre(i), cellCentre(j), tool.rotation));
    if (tool.kind === SCREEN) {
      // the next thing to do is to choose what it shows
      this.setTool({ type: 'select' });
      this.select((this.s.draft.items?.length ?? 1) - 1);
    }
    return true;
  }

  /** Whether item `index` could stand at grid cell (i, j). */
  public canMove(index: number, i: number, j: number): boolean {
    const p = this.layout().placed.find(x => x.index === index);
    return p !== undefined && this.layout().occupancy.fits(i, j, p.deco.footprint, index);
  }

  /** Moves item `index` to grid cell (i, j) if it fits there; `merge` as for edit. */
  public move(index: number, i: number, j: number, merge: boolean): boolean {
    if (!this.canMove(index, i, j)) {
      return false;
    }
    this.edit(d => moveItem(d, index, cellCentre(i), cellCentre(j)), merge);
    return true;
  }

  /** Turns the item about to be placed, or else the selected item. */
  public rotate(degrees: number): void {
    const { tool, selection } = this.s;
    if (tool.type === 'place') {
      this.store.set({ tool: { ...tool, rotation: (((tool.rotation + degrees) % 360) + 360) % 360 } });
    } else if (selection !== null) {
      this.edit(d => rotateItem(d, selection, degrees));
    }
  }

  public removeSelected(): void {
    const { selection } = this.s;
    if (selection !== null) {
      this.edit(d => removeItem(d, selection));
      this.store.set({ selection: null });
    }
  }

  public select(i: number | null): void {
    this.store.set({ selection: i });
  }

  /** Picks a decoration to place, or goes back to selecting when it is already picked (or kind is null). */
  public pick(kind: string | null): void {
    const { tool } = this.s;
    if (kind === null || (tool.type === 'place' && tool.kind === kind)) {
      this.setTool({ type: 'select' });
    } else {
      this.setTool({ type: 'place', kind, rotation: tool.type === 'place' ? tool.rotation : 0 });
    }
  }

  public setTool(tool: Tool): void {
    this.store.set({ tool, selection: tool.type === 'place' ? null : this.s.selection });
  }

  /** Saves the draft. `swapCid` overrides the CID the save must replace (overwriting after a conflict). */
  public async save(swapCid?: string | null): Promise<void> {
    const { account, home, draft, base, phase } = this.s;
    if (!(account && home) || (phase !== 'editing' && phase !== 'conflict')) {
      return;
    }
    this.store.set({ phase: 'saving', message: null });
    const record = forSaving(draft, new Date());
    try {
      await ensureSession(account);
      const cid = await savePlot(account.client, account.did, record, swapCid === undefined ? base.cid : swapCid);
      this.store.set({
        phase: 'editing',
        base: { cid, record },
        saved: draft,
      });
      this.deps.layer.setPublished(home.cx, home.cz, record);
    } catch (e) {
      if (e instanceof SessionEndedError) {
        // signed out now; the draft stays on screen until the editor closes
        this.store.set({ phase: 'editing', account: null, message: e.message });
      } else if (e instanceof RecordConflictError) {
        this.store.set({ phase: 'conflict', message: 'Your plot was changed somewhere else since you opened it' });
      } else {
        this.store.set({ phase: 'editing', message: `could not save: ${errorText(e)}` });
      }
    }
  }

  /** After a conflict: replaces the stored record with the draft. */
  public async overwrite(): Promise<void> {
    const { account } = this.s;
    if (!account) {
      return;
    }
    let latest: Awaited<ReturnType<typeof fetchPlot>>;
    try {
      latest = await fetchPlot(account.did, this.deps.locate);
    } catch (e) {
      this.store.set({ message: `could not read the stored plot: ${errorText(e)}` });
      return;
    }
    await this.save(latest?.cid ?? null);
  }

  /** After a conflict: drops the draft and edits the stored record instead. */
  public async loadLatest(): Promise<void> {
    this.close(true);
    await this.open();
  }

  /** Leaves edit mode; asks first when there are unsaved changes, unless `force`. Returns whether it left. */
  public close(force = false): boolean {
    const { home, phase } = this.s;
    if (phase === 'off' || phase === 'saving' || !home) {
      return false;
    }
    if (!force && this.dirty && !confirm('Discard your unsaved changes to the plot?')) {
      return false;
    }
    this.deps.layer.setPreview(home.cx, home.cz, null);
    this.store.set({ phase: 'off', selection: null, tool: { type: 'select' }, message: null });
    void this.placePlayerInFront(home.cx, home.cz);
    return true;
  }

  /** Puts the player on the street in front of the plot, facing it, before the controller comes back. */
  private async placePlayerInFront(cx: number, cz: number): Promise<void> {
    const { snapshot, player } = this.deps;
    const { seed } = snapshot.manifest;
    const front: P2 = plotFront(seed, cx, cz, { x: 0, z: 0 });
    const centre = cellToWorld(seed, cx, cz, { x: 0, z: 0 });
    // without the ground height the player drops in from where the editor left them
    const y = await groundAt(snapshot, front.x, front.z).catch(() => player.y);
    player.teleport = {
      x: front.x,
      y,
      z: front.z,
      heading: Math.atan2(-(centre.x - front.x), -(centre.z - front.z)),
    };
  }
}
