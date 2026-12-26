import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { breaks } from './evolution.ts';

const root = join(import.meta.dirname, '..');
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;

describe('our lexicons', () => {
  const files = globSync('**/*.json', { cwd: join(root, 'lexicons') });

  it.each(files)('%s has the id of its path', file => {
    expect(read(join(root, 'lexicons', file)).id).toBe(file.replace(/\.json$/, '').replaceAll(/[/\\]/g, '.'));
  });

  // published/ is a copy of what the network has (docs/lexicons.md); it is empty until the first release
  const published = globSync('**/*.json', { cwd: join(root, 'published') });

  it('still fit what is published', () => {
    const broken = published.flatMap(file => {
      const now = join(root, 'lexicons', file);
      return existsSync(now) ? breaks(read(join(root, 'published', file)), read(now)) : [`${file} is gone`];
    });
    expect(broken).toEqual([]);
  });
});

describe('breaks', () => {
  const lexicon = (properties: object, required: string[] = ['a'], more: object = {}) => ({
    lexicon: 1,
    id: 'com.example.thing',
    defs: { main: { type: 'record', key: 'tid', record: { type: 'object', required, properties } }, ...more },
  });
  const a = { type: 'string', maxLength: 10, knownValues: ['one'] };
  const place = { type: 'union', refs: ['#x'] };
  const before = lexicon({ a, place });

  it.each([
    ['nothing', before],
    ['a new optional field', lexicon({ a, place, b: { type: 'integer' } })],
    ['a new definition', lexicon({ a, place }, ['a'], { x: { type: 'object', properties: {} } })],
    ['words and known values', lexicon({ a: { ...a, description: 'An a.', knownValues: ['one', 'two'] }, place })],
    ['a new variant of an open union', lexicon({ a, place: { ...place, refs: ['#y', '#x'] } })],
  ])('allows %s', (_, after) => {
    expect(breaks(before, after)).toEqual([]);
  });

  it.each([
    ['a field that is gone or renamed', lexicon({ a })],
    ['another type', lexicon({ a: { ...a, type: 'integer' }, place })],
    ['another limit', lexicon({ a: { ...a, maxLength: 20 }, place })],
    ['a new limit', lexicon({ a: { ...a, minLength: 1 }, place })],
    ['a new required field', lexicon({ a, place, b: { type: 'integer' } }, ['a', 'b'])],
    ['a required field that becomes optional', lexicon({ a, place }, [])],
    ['a variant that is gone', lexicon({ a, place: { ...place, refs: ['#y'] } })],
    ['a union that closes', lexicon({ a, place: { ...place, closed: true } })],
    ['another key', { ...before, defs: { main: { ...before.defs.main, key: 'any' } } }],
  ])('refuses %s', (_, after) => {
    expect(breaks(before, after)).not.toEqual([]);
  });

  it('refuses any change of a closed union', () => {
    const closed = { ...place, closed: true };
    expect(breaks(lexicon({ a, place: closed }), lexicon({ a, place: { ...closed, refs: ['#x', '#y'] } }))).toEqual([
      'com.example.thing/defs/main/record/properties/place/refs changed',
    ]);
  });
});
