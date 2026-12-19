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
} from '@atcute/oauth-browser-client';

/**
 * Full repo access, because bsky.social did not list granular scopes (`repo:garden.profile.plot`) when this was
 * written. Narrow it to the plot collection once they work. `transition:generic` writes the plot record,
 * `transition:chat.bsky` opens a direct-message conversation from a plot.
 */
const SCOPE = 'atproto transition:generic transition:chat.bsky';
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
  configured = true;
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
}

const account = (agent: OAuthUserAgent): Account => ({ did: agent.sub, client: new Client({ handler: agent }), agent });

/** Why sign-in cannot work on this page, or null. Loopback redirects must use 127.0.0.1, not localhost. */
export function signInBlocker(): string | null {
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
 * Null if nobody is signed in or the session cannot be resumed.
 */
export function restoreAccount(): Promise<Account | null> {
  // once per page: the redirect parameters can be used only once (StrictMode runs effects twice)
  restoring ??= restore();
  return restoring;
}

let restoring: Promise<Account | null> | null = null;

async function restore(): Promise<Account | null> {
  configure();
  const params = new URLSearchParams(location.hash.slice(1));
  if (isRedirect(params)) {
    // scrub the parameters so a reload does not replay them
    history.replaceState(null, '', location.pathname + location.search);
    const { session } = await finalizeAuthorization(params);
    return account(new OAuthUserAgent(session));
  }
  const did = listStoredSessions()[0];
  if (!did) {
    return null;
  }
  try {
    return account(new OAuthUserAgent(await getSession(did, { allowStale: true })));
  } catch {
    deleteStoredSession(did);
    return null;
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
