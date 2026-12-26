// Sign-in with atproto OAuth as a public browser client (@atcute/oauth-browser-client). The session lives in the
// library's local storage; we only remember which DID is signed in. In development the client is the loopback client
// (`http://localhost?...`), which needs the page on 127.0.0.1 (vite.config.ts). In production the client id is
// `<origin>/oauth-client-metadata.json`, which the deployment must serve (not set up yet).
import { Client } from '@atcute/client';
import {
  CompositeDidDocumentResolver,
  LocalActorResolver,
  PlcDidDocumentResolver,
  WebDidDocumentResolver,
  XrpcHandleResolver,
} from '@atcute/identity-resolver';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import {
  configureOAuth,
  createAuthorizationUrl,
  deleteStoredSession,
  finalizeAuthorization,
  getSession,
  listStoredSessions,
  OAuthUserAgent,
  TokenRefreshError,
} from '@atcute/oauth-browser-client';

/**
 * Granular permissions (atproto.com/specs/permission): write access to the game's own collections, and two chat
 * calls (may the player write to an account, and find or create that conversation) through the PDS proxy to Bluesky's
 * chat service. Reads need no
 * scope, they go to public endpoints. The `#` in the service id is escaped, as the spec requires inside a scope.
 */
const SCOPE = [
  'atproto',
  'repo:garden.profile.plot',
  'repo:garden.profile.optOut',
  'repo:garden.profile.like',
  'repo:garden.profile.marker',
  'rpc:chat.bsky.convo.getConvoAvailability?aud=did:web:api.bsky.chat%23bsky_chat',
  'rpc:chat.bsky.convo.getConvoForMembers?aud=did:web:api.bsky.chat%23bsky_chat',
].join(' ');
const APPVIEW = 'https://public.api.bsky.app';

export interface Account {
  did: Did;
  /** Authenticated against the account's PDS. */
  client: Client;
  agent: OAuthUserAgent;
}

let configured = false;

function configure(): void {
  if (configured) {
    return;
  }
  const redirect = `${location.origin}/`;
  const clientId = import.meta.env.DEV
    ? `http://localhost?redirect_uri=${encodeURIComponent(redirect)}&scope=${encodeURIComponent(SCOPE)}`
    : `${location.origin}/oauth-client-metadata.json`;
  configureOAuth({
    metadata: { client_id: clientId, redirect_uri: redirect },
    identityResolver: new LocalActorResolver({
      handleResolver: new XrpcHandleResolver({ serviceUrl: APPVIEW }),
      didDocumentResolver: new CompositeDidDocumentResolver({
        methods: { plc: new PlcDidDocumentResolver(), web: new WebDidDocumentResolver() },
      }),
    }),
  });
  configured = true;
}

const account = (agent: OAuthUserAgent): Account => ({ did: agent.sub, client: new Client({ handler: agent }), agent });

/** The library locks its sessions between tabs, which browsers allow only on HTTPS pages and on this machine. */
const canSignIn = (): boolean => globalThis.isSecureContext;

/** Why sign-in cannot work on this page, or null. Loopback redirects must use 127.0.0.1, not localhost. */
export function signInBlocker(): string | null {
  if (!canSignIn()) {
    return 'Sign-in needs a secure page (HTTPS). You can look around without it.';
  }
  return import.meta.env.DEV && location.hostname === 'localhost'
    ? 'Sign-in needs the page on 127.0.0.1 instead of localhost'
    : null;
}

/** Sends the browser to the account's authorization server; the page comes back to the redirect URL. */
export async function signIn(handle: string): Promise<void> {
  configure();
  const url = await createAuthorizationUrl({
    target: { type: 'account', identifier: handle.replace(/^@/, '') as ActorIdentifier },
    scope: SCOPE,
  });
  // the redirect URL has no query; keep the settings (snapshot, walk mode) for the way back
  sessionStorage.setItem(RETURN_KEY, location.search);
  // give the library time to persist its state before the page goes away
  await new Promise(r => setTimeout(r, 200));
  location.assign(url);
}

const RETURN_KEY = 'profile-garden:return';
/**
 * The permissions the stored session was asked for. Compared with SCOPE instead of the granted scope, which the server
 * may write differently (order, escaping).
 */
const SCOPE_KEY = 'profile-garden:scope';

const isRedirect = (params: URLSearchParams): boolean =>
  params.has('state') && (params.has('code') || params.has('error'));

/** On the OAuth redirect, puts back the query the page had before sign-in. Call before reading the settings. */
export function restoreReturnQuery(): void {
  const back = sessionStorage.getItem(RETURN_KEY);
  if (back !== null && isRedirect(new URLSearchParams(location.hash.slice(1)))) {
    sessionStorage.removeItem(RETURN_KEY);
    history.replaceState(null, '', location.pathname + back + location.hash);
  }
}

/**
 * The signed-in account: finishes a sign-in if the page is the OAuth redirect, else resumes a stored session.
 * Null if nobody is signed in or the session cannot be resumed. Throws SessionEndedError when the game now needs other
 * permissions than the player gave it.
 */
export function restoreAccount(): Promise<Account | null> {
  // once per page: the redirect parameters can be used only once (StrictMode runs effects twice)
  restoring ??= restore();
  return restoring;
}

/** The account that was signed in last on this device, before its session is checked. */
export function rememberedAccount(): Did | null {
  if (!canSignIn()) {
    return null;
  }
  configure();
  return listStoredSessions()[0] ?? null;
}

let restoring: Promise<Account | null> | null = null;

async function restore(): Promise<Account | null> {
  if (!canSignIn()) {
    return null;
  }
  configure();
  const params = new URLSearchParams(location.hash.slice(1));
  if (isRedirect(params)) {
    // scrub the parameters so a reload does not replay them
    history.replaceState(null, '', location.pathname + location.search);
    const { session } = await finalizeAuthorization(params);
    localStorage.setItem(SCOPE_KEY, SCOPE);
    return account(new OAuthUserAgent(session));
  }
  const did = listStoredSessions()[0];
  if (!did) {
    return null;
  }
  const stored = await getSession(did, { allowStale: true });
  if (localStorage.getItem(SCOPE_KEY) !== SCOPE) {
    // granted for other permissions than the game asks for now: revoke it, and let the player sign in again
    await signOut(account(new OAuthUserAgent(stored)));
    throw new SessionEndedError('The game can do more now and needs your permission for it. Please sign in again.');
  }
  try {
    // refreshes the access token if it expires within a minute, so a session the server ended shows as signed out
    // now rather than when the player saves
    return account(new OAuthUserAgent(await getSession(did)));
  } catch (e) {
    if (e instanceof TokenRefreshError) {
      deleteStoredSession(did);
      return null;
    }
    // offline, or the authorization server did not answer: keep the session; the next write tries to refresh again
    return account(new OAuthUserAgent(await getSession(did, { allowStale: true })));
  }
}

/** The authorization server ended the session (it expired or was revoked): the player has to sign in again. */
export class SessionEndedError extends Error {
  public override name = 'SessionEndedError';
}

/**
 * Makes sure the account's access token is valid for at least another minute before a write, refreshing it if not.
 * The agent itself refreshes only after the PDS has turned a request down; asking first keeps a write from depending
 * on that retry. Throws SessionEndedError, and forgets the session, if the refresh token no longer works.
 */
export async function ensureSession(a: Account): Promise<void> {
  try {
    await a.agent.getSession();
  } catch (e) {
    if (e instanceof TokenRefreshError) {
      deleteStoredSession(a.did);
      throw new SessionEndedError('Your sign-in has ended. Sign in again to save.', { cause: e });
    }
    throw e;
  }
}

export async function signOut(a: Account): Promise<void> {
  restoring = Promise.resolve(null);
  try {
    await a.agent.signOut();
  } catch {
    deleteStoredSession(a.did);
  }
}
