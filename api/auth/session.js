import {
  decryptPayload,
  encryptPayload,
  getAppOrigin,
  getAuthConfig,
  isSecureOrigin,
  jsonResponse,
  parseCookies,
  serializeCookie,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from '../_lib/authCrypto.js';

async function handleSession(request) {
  const origin = getAppOrigin(request);
  const secure = isSecureOrigin(origin);
  const config = getAuthConfig();

  if (!config.configured) {
    return jsonResponse({ configured: false, authenticated: false });
  }

  const cookies = parseCookies(request.headers.get('cookie'));
  const session = decryptPayload(cookies[SESSION_COOKIE], config.sessionSecret);

  if (!session || typeof session.refreshToken !== 'string' || !session.refreshToken) {
    return jsonResponse({ configured: true, authenticated: false });
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: session.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    const tokenData = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || !tokenData.access_token) {
      if (
        tokenData.error === 'invalid_grant' ||
        tokenRes.status === 400 ||
        tokenRes.status === 401
      ) {
        const clearedCookie = serializeCookie(SESSION_COOKIE, '', {
          maxAge: 0,
          path: '/api/auth',
          httpOnly: true,
          secure,
          sameSite: 'Lax',
        });
        return jsonResponse(
          { configured: true, authenticated: false, expired: true },
          200,
          { 'Set-Cookie': clearedCookie }
        );
      }

      return jsonResponse(
        {
          configured: true,
          authenticated: false,
          error: 'Google-Token-Erneuerung vorübergehend fehlgeschlagen.',
        },
        502
      );
    }

    const updatedSession = {
      refreshToken:
        typeof tokenData.refresh_token === 'string' && tokenData.refresh_token
          ? tokenData.refresh_token
          : session.refreshToken,
      email: typeof session.email === 'string' ? session.email : '',
      name: typeof session.name === 'string' ? session.name : '',
      picture: typeof session.picture === 'string' ? session.picture : '',
      updatedAt: Date.now(),
    };

    const refreshedCookie = serializeCookie(
      SESSION_COOKIE,
      encryptPayload(updatedSession, config.sessionSecret),
      {
        maxAge: SESSION_MAX_AGE,
        path: '/api/auth',
        httpOnly: true,
        secure,
        sameSite: 'Lax',
      }
    );

    const expiresInSec = Math.max(60, Number(tokenData.expires_in ?? 3600) - 90);
    const expiresAt = Date.now() + expiresInSec * 1000;

    return jsonResponse(
      {
        configured: true,
        authenticated: true,
        accessToken: tokenData.access_token,
        expiresAt,
        user: {
          email: updatedSession.email,
          displayName: updatedSession.name,
          ...(updatedSession.picture ? { photoLink: updatedSession.picture } : {}),
        },
      },
      200,
      { 'Set-Cookie': refreshedCookie }
    );
  } catch {
    return jsonResponse(
      {
        configured: true,
        authenticated: false,
        error: 'Netzwerkfehler bei der Sitzungsverlängerung.',
      },
      502
    );
  }
}

export async function GET(request) {
  return handleSession(request);
}

export async function POST(request) {
  return handleSession(request);
}
