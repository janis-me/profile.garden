// What the game asks for at sign-in, and the client metadata that names it. No browser code: vite.config.ts writes the
// metadata into the build from here, so the file on the server always fits what the game asks for.

/**
 * Granular permissions (atproto.com/specs/permission): write access to the game's own collections, and two chat
 * calls (may the player write to an account, and find or create that conversation) through the PDS proxy to Bluesky's
 * chat service. Reads need no scope, they go to public endpoints. The `#` in the service id is escaped, as the spec
 * requires inside a scope.
 */
export const SCOPE = [
  'atproto',
  'repo:garden.profile.plot',
  'repo:garden.profile.optOut',
  'repo:garden.profile.like',
  'repo:garden.profile.marker',
  'rpc:chat.bsky.convo.getConvoAvailability?aud=did:web:api.bsky.chat%23bsky_chat',
  'rpc:chat.bsky.convo.getConvoForMembers?aud=did:web:api.bsky.chat%23bsky_chat',
].join(' ');

/**
 * What a post with a picture needs. Never part of the normal sign-in: it is asked for when the player wants to post for
 * the first time.
 */
export const POST_SCOPE = 'repo:app.bsky.feed.post?action=create blob:image/*';

/** Everything the game may ever ask for; the client metadata must list it. */
export const CLIENT_SCOPE = `${SCOPE} ${POST_SCOPE}`;

export const METADATA_FILE = 'oauth-client-metadata.json';

/** The game as an OAuth client at an origin (atproto.com/specs/oauth): a public client in the browser. */
export const clientMetadata = (origin: string) => ({
  client_id: `${origin}/${METADATA_FILE}`,
  client_name: 'profile.garden',
  client_uri: origin,
  redirect_uris: [`${origin}/`],
  scope: CLIENT_SCOPE,
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  application_type: 'web',
  token_endpoint_auth_method: 'none',
  dpop_bound_access_tokens: true,
});
