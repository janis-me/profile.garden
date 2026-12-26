import { describe, expect, it, vi } from 'vitest';
import { OptOuts } from '../src/profiles/OptOuts.ts';

const OUT = 'did:plc:outooooooooooooooooooooo';
const OTHER = 'did:plc:otherooooooooooooooooooo';
const nowhere = () => Promise.resolve(null);

describe('OptOuts', () => {
  it('hides listed accounts, also while their server cannot be asked', async () => {
    const optOuts = new OptOuts(Promise.resolve(new Set([OUT])), nowhere);
    expect(await optOuts.hides(OUT)).toBe(true);
    expect(await optOuts.hides(OTHER)).toBe(false);
  });

  it('follows what the player just chose', async () => {
    const optOuts = OptOuts.none(nowhere);
    optOuts.set(OUT, true);
    expect(await optOuts.hides(OUT)).toBe(true);
    optOuts.set(OUT, false);
    expect(await optOuts.hides(OUT)).toBe(false);
  });

  it('hides nobody when the list does not load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const optOuts = new OptOuts(Promise.reject(new Error('offline')), nowhere);
    expect(await optOuts.hides(OUT)).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
