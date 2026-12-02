import {
  computePkceChallenge,
  encryptPayload,
  generateRandomToken,
  getAppOrigin,
  getAuthConfig,
  isSecureOrigin,
  OAUTH_TX_COOKIE,
  serializeCookie,
  TX_MAX_AGE,
} from '../_lib/authCrypto.js';

export async function GET(request) {
  const origin = getAppOrigin(request);
  const config = getAuthConfig();

  if (!config.configured) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/?auth_error=not_configured`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const state = generateRandomToken(24);
  const codeVerifier = generateRandomToken(48);
  const codeChallenge = computePkceChallenge(codeVerifier);

  const txCookieValue = encryptPayload(
    { state, codeVerifier, createdAt: Date.now() },
    config.sessionSecret
  );

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', `${origin}/api/auth/callback`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive openid email profile');
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', 'consent select_account');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  const headers = new Headers({
    Location: authUrl.toString(),
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
  headers.append(
    'Set-Cookie',
    serializeCookie(OAUTH_TX_COOKIE, txCookieValue, {
      maxAge: TX_MAX_AGE,
      path: '/api/auth',
      httpOnly: true,
      secure: isSecureOrigin(origin),
      sameSite: 'Lax',
    })
  );

  return new Response(null, { status: 302, headers });
}
