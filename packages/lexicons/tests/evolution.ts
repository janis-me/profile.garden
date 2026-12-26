// The rules for changing a published lexicon (atproto.com/specs/lexicon, "Lexicon Evolution"): old data must stay valid
// under the new schema and new data under the old one. So a change may only add: optional fields, definitions, known
// values and variants of open unions, and it may reword descriptions.

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const names = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).sort() : []);

/** Free to change: they are for readers, or validators ignore them. */
const FREE = new Set(['description', 'knownValues']);
/** Maps from names to schemas, which may grow. */
const MAPS = new Set(['defs', 'properties']);

const entryBreaks = (before: unknown, after: unknown, at: string): string[] =>
  isObject(before) && isObject(after) ? breaks(before, after, at) : [`${at} is gone`];

/** What a new version of a schema breaks, as one line per place; empty when it may be published. */
export function breaks(before: Json, after: Json, path = String(before.id ?? '')): string[] {
  const out: string[] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[key];
    const b = after[key];
    const at = `${path}/${key}`;
    if (FREE.has(key) || same(a, b)) {
      continue;
    }
    if (MAPS.has(key) && isObject(a) && isObject(b)) {
      out.push(...Object.keys(a).flatMap(name => entryBreaks(a[name], b[name], `${at}/${name}`)));
    } else if (key === 'required') {
      if (!same(names(a), names(b))) {
        out.push(`${at} changed`);
      }
    } else if (key === 'refs' && before.closed !== true) {
      const gone = names(a).filter(r => !names(b).includes(r));
      out.push(...gone.map(r => `${at} lost ${r}`));
    } else if (isObject(a) && isObject(b)) {
      out.push(...breaks(a, b, at));
    } else {
      out.push(`${at} changed`);
    }
  }
  return out;
}
