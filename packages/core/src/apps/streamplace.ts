import { z } from 'zod';
import { blobUrl, fetchRecord, timedFetch } from '../repos.ts';
import {
  type AppAccess,
  type AtprotoApp,
  byHandle,
  type LiveDetails,
  type LiveStream,
  type LiveWarning,
} from './app.ts';

const SERVICE = 'https://stream.place';
const MAX_STREAMS = 100;

export const streamplace: AtprotoApp = {
  id: 'streamplace',
  name: 'Streamplace',
  about: 'Live streams',
  prefixes: ['place.stream.'],
  url: byHandle(`${SERVICE}/`),
  live: { streams, details, player: byHandle(`${SERVICE}/embed/`) },
};

const view = z.object({
  author: z.object({ did: z.string(), handle: z.string() }),
  record: z.object({
    title: z.string().default(''),
    createdAt: z.string().optional(),
    endedAt: z.string().optional(),
    thumb: z.object({ ref: z.object({ $link: z.string() }) }).optional(),
  }),
  viewerCount: z.object({ count: z.number() }).optional(),
});

async function streams(access: AppAccess): Promise<LiveStream[]> {
  const res = await timedFetch(access)(`${SERVICE}/xrpc/place.stream.live.getLiveUsers?limit=${MAX_STREAMS}`);
  if (!res.ok) {
    throw new Error(`getLiveUsers failed: HTTP ${res.status}`);
  }
  const { streams: found } = z.object({ streams: z.array(z.unknown()).default([]) }).parse(await res.json());
  return found.flatMap(raw => {
    const s = view.safeParse(raw).data;
    if (!s || s.record.endedAt) {
      return [];
    }
    return [
      {
        did: s.author.did,
        handle: s.author.handle,
        title: s.record.title,
        since: s.record.createdAt ?? null,
        viewers: s.viewerCount?.count ?? 0,
        picture: s.record.thumb?.ref.$link ?? null,
      },
    ];
  });
}

const configuration = z.object({
  contentWarnings: z.object({ warnings: z.array(z.string()).default([]) }).optional(),
});

/** The tokens of `place.stream.metadata.contentWarnings`. */
const WARNINGS: Readonly<Record<string, LiveWarning>> = {
  death: { label: 'death', level: 'strong' },
  drugUse: { label: 'drug use', level: 'strong' },
  fantasyViolence: { label: 'cartoon violence', level: 'mild' },
  flashingLights: { label: 'flashing lights', level: 'mild' },
  language: { label: 'strong language', level: 'mild' },
  nudity: { label: 'nudity', level: 'adult' },
  PII: { label: 'personal information', level: 'strong' },
  sexuality: { label: 'sexual content', level: 'adult' },
  suffering: { label: 'suffering', level: 'strong' },
  violence: { label: 'violence', level: 'strong' },
};
const OTHER: LiveWarning = { label: 'something the streamer warns about', level: 'strong' };

/** Throws if the streamer's server does not answer: without it nobody knows what they warn about. */
async function details(stream: LiveStream, access: AppAccess): Promise<LiveDetails> {
  const [stored, picture] = await Promise.all([
    fetchRecord(stream.did, 'place.stream.metadata.configuration', 'self', access.locate, access),
    stream.picture === null ? null : blobUrl(stream.did, stream.picture, access.locate),
  ]);
  const tokens = configuration.safeParse(stored?.value).data?.contentWarnings?.warnings ?? [];
  return { picture, warnings: tokens.map(t => WARNINGS[t.slice(t.indexOf('#') + 1)] ?? OTHER) };
}
