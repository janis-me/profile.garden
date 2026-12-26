// Until autumn 2026 a repository was one `sh.tangled.repo` record of its owner. Now the owner has a declaration (its key
// is the name) that points to the repository, an account of its own with a description in its manifest. Accounts have
// either or both, so both are read (docs/research/24-atproto-apps.md).
import { z } from 'zod';
import { fetchRecord, fetchRecords } from '../repos.ts';
import { type Actor, type AppAccess, type AtprotoApp, byHandle, type FeedItem, type FeedPage } from './app.ts';

const PAGE = 12;

const declaration = z.object({ repo: z.string(), createdAt: z.string().optional() });
const manifest = z.object({ description: z.string().optional() });
const legacy = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  createdAt: z.string().optional(),
  knot: z.string().optional(),
});

interface Repository {
  name: string;
  /** The account of the repository; its manifest has the description when the owner's record does not. */
  did: string | null;
  description: string | null;
  at: string | null;
}

export const tangled: AtprotoApp = {
  id: 'tangled',
  name: 'Tangled',
  about: 'Code',
  prefixes: ['org.tangled.', 'sh.tangled.'],
  url: byHandle('https://tangled.org/@'),
  feed: {
    title: 'Repositories',
    load: async (actor, access) => page(await repositories(actor, access), actor, access),
  },
};

async function repositories(actor: Actor, access: AppAccess): Promise<Repository[]> {
  const [now, before] = await Promise.all(
    (['org.tangled.repo.declaration', 'sh.tangled.repo'] as const).map(collection =>
      fetchRecords(actor.did, collection, access.locate, access),
    ),
  );
  const byName = new Map<string, Repository>();
  for (const { rkey, value } of before ?? []) {
    const r = legacy.safeParse(value).data;
    // a server on the owner's own machine: nobody else can open it
    if (r && !r.knot?.startsWith('localhost')) {
      const name = r.name || rkey;
      byName.set(name.toLowerCase(), { name, did: null, description: r.description ?? null, at: r.createdAt ?? null });
    }
  }
  for (const { rkey, value } of now ?? []) {
    const r = declaration.safeParse(value).data;
    if (r) {
      const old = byName.get(rkey.toLowerCase());
      byName.set(rkey.toLowerCase(), {
        name: rkey,
        did: r.repo,
        description: old?.description ?? null,
        at: r.createdAt ?? old?.at ?? null,
      });
    }
  }
  return [...byName.values()].sort((a, b) => time(b.at) - time(a.at));
}

/** Dates come with different offsets, so they are compared as times. */
const time = (at: string | null): number => (at && Date.parse(at)) || 0;

async function page(all: readonly Repository[], actor: Actor, access: AppAccess): Promise<FeedPage> {
  const rest = all.slice(PAGE);
  return {
    items: await Promise.all(all.slice(0, PAGE).map(r => item(r, actor, access))),
    more: rest.length > 0 ? () => page(rest, actor, access) : null,
  };
}

async function item(r: Repository, actor: Actor, access: AppAccess): Promise<FeedItem> {
  return {
    id: r.name,
    url: `${tangled.url(actor)}/${encodeURIComponent(r.name)}`,
    title: r.name,
    text: r.description ?? (await describe(r.did, access)),
    at: r.at,
    pictures: [],
    adult: false,
    counts: [],
  };
}

/** A repository whose server does not answer is listed without a description. */
async function describe(did: string | null, access: AppAccess): Promise<string> {
  if (did === null) {
    return '';
  }
  const stored = await fetchRecord(did, 'org.tangled.repo.manifest', 'self', access.locate, access).catch(() => null);
  return manifest.safeParse(stored?.value).data?.description ?? '';
}
