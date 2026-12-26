import type { AppBskyEmbedImages, AppBskyEmbedVideo, AppBskyFeedDefs } from '@atcute/bluesky';
import type { ActorIdentifier } from '@atcute/lexicons';
import { isAdult, isHidden } from '../labels.ts';
import { type Actor, type AppAccess, type AtprotoApp, byHandle, type FeedItem, type FeedPage } from './app.ts';

const PAGE = 20;

export const bluesky: AtprotoApp = {
  id: 'bluesky',
  name: 'Bluesky',
  about: 'Posts',
  prefixes: ['app.bsky.'],
  url: byHandle('https://bsky.app/profile/'),
  feed: { title: 'Posts', load: posts },
};

async function posts(actor: Actor, access: AppAccess, cursor?: string): Promise<FeedPage> {
  const res = await access.appview.get('app.bsky.feed.getAuthorFeed', {
    params: {
      actor: actor.did as ActorIdentifier,
      filter: 'posts_no_replies',
      limit: PAGE,
      ...(cursor ? { cursor } : {}),
    },
  });
  if (!res.ok) {
    throw new Error(`getAuthorFeed failed: ${res.data.error}`);
  }
  const next = res.data.cursor;
  return {
    items: res.data.feed.flatMap(entry => item(entry, actor)),
    more: next ? () => posts(actor, access, next) : null,
  };
}

/**
 * Only what the account wrote itself: a repost is by somebody who did not choose to be shown here, and the same is true
 * for a quoted post, which stays behind the link.
 */
function item({ post, reason }: AppBskyFeedDefs.FeedViewPost, actor: Actor): FeedItem[] {
  const labels = [...(post.labels ?? []), ...(post.author.labels ?? [])];
  if (reason || post.author.did !== actor.did || isHidden(labels)) {
    return [];
  }
  const record = post.record as { text?: unknown; createdAt?: unknown };
  const adult = isAdult(labels);
  return [
    {
      id: post.uri,
      url: `https://bsky.app/profile/${actor.did}/post/${post.uri.slice(post.uri.lastIndexOf('/') + 1)}`,
      title: null,
      text: typeof record.text === 'string' ? record.text : '',
      at: typeof record.createdAt === 'string' ? record.createdAt : post.indexedAt,
      pictures: adult ? [] : pictures(post.embed),
      adult,
      counts: [
        { label: 'replies', value: post.replyCount ?? 0 },
        { label: 'reposts', value: post.repostCount ?? 0 },
        { label: 'likes', value: post.likeCount ?? 0 },
      ],
    },
  ];
}

function pictures(embed: AppBskyFeedDefs.PostView['embed']): FeedItem['pictures'] {
  switch (embed?.$type) {
    case 'app.bsky.embed.images#view':
    case 'app.bsky.embed.video#view':
      return media(embed);
    case 'app.bsky.embed.recordWithMedia#view':
      return embed.media.$type === 'app.bsky.embed.images#view' || embed.media.$type === 'app.bsky.embed.video#view'
        ? media(embed.media)
        : [];
    default:
      return [];
  }
}

/** A video shows its first picture; it plays on Bluesky. */
const media = (view: AppBskyEmbedImages.View | AppBskyEmbedVideo.View): FeedItem['pictures'] => {
  if ('images' in view) {
    return view.images.map(i => ({ url: i.thumb, alt: i.alt }));
  }
  return view.thumbnail ? [{ url: view.thumbnail, alt: view.alt ?? 'A video' }] : [];
};
