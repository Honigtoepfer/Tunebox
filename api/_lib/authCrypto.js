import crypto from 'node:crypto';

export const OAUTH_TX_COOKIE = 'tb_oauth_tx';
export const SESSION_COOKIE = 'tb_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 90; // 90 Tage (sliding)
export const TX_MAX_AGE = 60 * 10; // 10 Minuten

/**
 * Reads Google OAuth BFF configuration from server environment variables.
 */
export function getAuthConfig() {
  const clientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  ).trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const sessionSecret = (process.env.SESSION_SECRET || '').trim();

  return {
    configured: Boolean(clientId && clientSecret && sessionSecret.length >= 16),
    clientId,
    clientSecret,
    sessionSecret,
  };
}

/**
 * Resolves the canonical public origin for OAuth redirect_uri construction.
 */
export function getAppOrigin(request) {
  const explicitUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (explicitUrl) return explicitUrl;

  const reqUrl = new URL(request.url);
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.split(',')[0]?.trim();

  if (forwardedHost) {
    const proto = forwardedProto || reqUrl.protocol.replace(/:$/, '') || 'https';
    return `${proto}://${forwardedHost}`;
  }

  return reqUrl.origin;
}

export function isSecureOrigin(origin) {
  return origin.startsWith('https://');
}

function deriveAesKey(secret) {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptPayload(payload, secret) {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptPayload(token, secret) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const key = deriveAesKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function computePkceChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawVal);
    } catch {
      cookies[name] = rawVal;
    }
  }
  return cookies;
}

export function serializeCookie(
  name,
  value,
  { maxAge, path = '/', httpOnly = true, secure = true, sameSite = 'Lax' } = {}
) {
  const segments = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === 'number') {
    segments.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (httpOnly) segments.push('HttpOnly');
  if (secure) segments.push('Secure');
  return segments.join('; ');
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}
