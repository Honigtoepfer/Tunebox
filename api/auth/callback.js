import {
  decryptPayload,
  encryptPayload,
  getAppOrigin,
  getAuthConfig,
  isSecureOrigin,
  OAUTH_TX_COOKIE,
  parseCookies,
  serializeCookie,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  timingSafeEqualStr,
  TX_MAX_AGE,
} from '../_lib/authCrypto.js';

function redirectHome(origin, errorCode, cookies = []) {
  const target = errorCode
    ? `${origin}/?auth_error=${encodeURIComponent(errorCode)}`
    : `${origin}/`;
  const headers = new Headers({
    Location: target,
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
  for (const cookie of cookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}

export async function GET(request) {
  const origin = getAppOrigin(request);
  const secure = isSecureOrigin(origin);
  const config = getAuthConfig();

  const clearTxCookie = serializeCookie(OAUTH_TX_COOKIE, '', {
    maxAge: 0,
    path: '/api/auth',
    httpOnly: true,
    secure,
    sameSite: 'Lax',
  });

  if (!config.configured) {
    return redirectHome(origin, 'not_configured', [clearTxCookie]);
  }

  const reqUrl = new URL(request.url);
  const errorParam = reqUrl.searchParams.get('error');
  if (errorParam) {
    return redirectHome(origin, 'cancelled', [clearTxCookie]);
  }

  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  const cookies = parseCookies(request.headers.get('cookie'));
  const tx = decryptPayload(cookies[OAUTH_TX_COOKIE], config.sessionSecret);

  const isExpiredTx =
    !tx ||
    typeof tx.createdAt !== 'number' ||
    Date.now() - tx.createdAt > TX_MAX_AGE * 1000;

  if (!code || !state || isExpiredTx || !timingSafeEqualStr(tx.state, state)) {
    return redirectHome(origin, 'invalid_state', [clearTxCookie]);
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        code_verifier: String(tx.codeVerifier || ''),
        grant_type: 'authorization_code',
        redirect_uri: `${origin}/api/auth/callback`,
      }),
    });

    if (!tokenRes.ok) {
      return redirectHome(origin, 'token_exchange_failed', [clearTxCookie]);
    }

    const tokenData = await tokenRes.json();
    const existingSession = decryptPayload(cookies[SESSION_COOKIE], config.sessionSecret);
    const refreshToken =
      tokenData.refresh_token ||
      (typeof existingSession?.refreshToken === 'string' ? existingSession.refreshToken : '');

    if (!refreshToken || !tokenData.access_token) {
      return redirectHome(origin, 'no_refresh_token', [clearTxCookie]);
    }

    const profile = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);

    const sessionPayload = {
      refreshToken,
      email: typeof profile?.email === 'string' ? profile.email : existingSession?.email || '',
      name: typeof profile?.name === 'string' ? profile.name : existingSession?.name || '',
      picture:
        typeof profile?.picture === 'string' ? profile.picture : existingSession?.picture || '',
      updatedAt: Date.now(),
    };

    const sessionCookie = serializeCookie(
      SESSION_COOKIE,
      encryptPayload(sessionPayload, config.sessionSecret),
      {
        maxAge: SESSION_MAX_AGE,
        path: '/api/auth',
        httpOnly: true,
        secure,
        sameSite: 'Lax',
      }
    );

    return redirectHome(origin, null, [clearTxCookie, sessionCookie]);
  } catch {
    return redirectHome(origin, 'token_exchange_failed', [clearTxCookie]);
  }
}
