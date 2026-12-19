// Google sign-in. Tokens live only in this browser's extension storage.
import { SignedOutError, type Channel } from '../messages.ts';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
/** Refresh a little early so a token cannot expire while a request is on its way. */
const EXPIRY_MARGIN_MS = 60_000;

interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  channel: Channel;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function loadSession(): Promise<Session | null> {
  const { session } = await chrome.storage.local.get('session');
  return (session as Session | undefined) ?? null;
}

async function requestToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: __CLIENT_ID__,
      client_secret: __CLIENT_SECRET__,
      ...params,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;

  // Google answers invalid_grant when access was revoked or has expired for good.
  if (body.error === 'invalid_grant') {
    await chrome.storage.local.remove('session');
    throw new SignedOutError('Your Google sign-in has expired. Please sign in again.');
  }
  throw new Error(`Google sign-in failed: ${body.error_description ?? response.status}`);
}

async function fetchOwnChannel(accessToken: string): Promise<Channel> {
  const response = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!response.ok) throw new Error(`Could not read your YouTube channel (${response.status}).`);
  const channel = (await response.json()).items?.[0];
  if (!channel) throw new Error('This Google account has no YouTube channel.');
  return { id: channel.id, title: channel.snippet.title };
}

export async function signIn(): Promise<Channel> {
  if (!__CLIENT_ID__) throw new Error('This build has no Google client ID. See the README.');

  // This flow, unlike chrome.identity.getAuthToken, lets the user pick a brand channel.
  const redirectUri = chrome.identity.getRedirectURL('oauth2');
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.search = new URLSearchParams({
    client_id: __CLIENT_ID__,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
  }).toString();

  const resultUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });
  const code = resultUrl && new URL(resultUrl).searchParams.get('code');
  if (!code) throw new Error('Google sign-in was not completed.');

  const token = await requestToken({
    code,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  if (!token.refresh_token) throw new Error('Google did not grant lasting access. Try again.');

  const session: Session = {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + token.expires_in * 1000,
    channel: await fetchOwnChannel(token.access_token),
  };
  await chrome.storage.local.set({ session });
  return session.channel;
}

export async function signOut(): Promise<null> {
  const session = await loadSession();
  await chrome.storage.local.remove(['session', 'samples']);
  if (session) {
    // Best effort: the local copy is already gone, even if Google cannot be reached.
    await fetch(REVOKE_URL, {
      method: 'POST',
      body: new URLSearchParams({ token: session.refreshToken }),
    }).catch(() => {});
  }
  return null;
}

export async function getAccount(): Promise<Channel | null> {
  return (await loadSession())?.channel ?? null;
}

/** Returns a working access token, renewing it when it is old or `forceRefresh` is set. */
export async function getAccessToken(forceRefresh = false): Promise<string> {
  const session = await loadSession();
  if (!session) throw new SignedOutError('Sign in with Google to use your playlists.');
  if (!forceRefresh && Date.now() < session.expiresAt - EXPIRY_MARGIN_MS) {
    return session.accessToken;
  }

  const token = await requestToken({
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });
  await chrome.storage.local.set({
    session: {
      ...session,
      accessToken: token.access_token,
      expiresAt: Date.now() + token.expires_in * 1000,
    },
  });
  return token.access_token;
}
