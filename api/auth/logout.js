import {
  decryptPayload,
  getAppOrigin,
  getAuthConfig,
  isSecureOrigin,
  jsonResponse,
  OAUTH_TX_COOKIE,
  parseCookies,
  serializeCookie,
  SESSION_COOKIE,
} from '../_lib/authCrypto.js';

export async function POST(request) {
  const origin = getAppOrigin(request);
  const secure = isSecureOrigin(origin);
  const config = getAuthConfig();
  const cookies = parseCookies(request.headers.get('cookie'));

  if (config.sessionSecret && cookies[SESSION_COOKIE]) {
    const session = decryptPayload(cookies[SESSION_COOKIE], config.sessionSecret);
    if (session?.refreshToken) {
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(session.refreshToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        }
      ).catch(() => {});
    }
  }

  const clearSessionCookie = serializeCookie(SESSION_COOKIE, '', {
    maxAge: 0,
    path: '/api/auth',
    httpOnly: true,
    secure,
    sameSite: 'Lax',
  });
  const clearTxCookie = serializeCookie(OAUTH_TX_COOKIE, '', {
    maxAge: 0,
    path: '/api/auth',
    httpOnly: true,
    secure,
    sameSite: 'Lax',
  });

  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': [clearSessionCookie, clearTxCookie],
  });
}
