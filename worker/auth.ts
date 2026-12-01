import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AuthSessionResponse } from '../shared/types';
import {
  getAppPassword,
  getJwtSecret,
  type AuthUserContext,
  type HonoAppEnv,
} from './env';

export const AUTH_COOKIE_NAME = 'eat_kitchen_session';
export const AUTH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

interface JwtHeader {
  alg: 'HS256';
  typ: 'JWT';
}

export interface SessionJwtPayload {
  sub: 'owner';
  role: 'owner';
  iat: number;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(input.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  return timingSafeEqualBytes(textEncoder.encode(a), textEncoder.encode(b));
}

export async function signSessionToken(
  secret: string,
  ttlSeconds: number = AUTH_TTL_SECONDS
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header: JwtHeader = { alg: 'HS256', typ: 'JWT' };
  const payload: SessionJwtPayload = {
    sub: 'owner',
    role: 'owner',
    iat: now,
    exp: now + ttlSeconds,
  };

  const encodedHeader = bytesToBase64Url(textEncoder.encode(JSON.stringify(header)));
  const encodedPayload = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await importHmacKey(secret);
  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(signingInput)
  );
  const encodedSignature = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${signingInput}.${encodedSignature}`;
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<AuthUserContext | null> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const headerBytes = base64UrlToBytes(encodedHeader);
  const payloadBytes = base64UrlToBytes(encodedPayload);
  const signatureBytes = base64UrlToBytes(encodedSignature);
  if (!headerBytes || !payloadBytes || !signatureBytes) {
    return null;
  }

  let header: Partial<JwtHeader>;
  let payload: Partial<SessionJwtPayload>;
  try {
    header = JSON.parse(textDecoder.decode(headerBytes)) as Partial<JwtHeader>;
    payload = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<SessionJwtPayload>;
  } catch {
    return null;
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    return null;
  }

  const key = await importHmacKey(secret);
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(signingInput)
  );
  const expectedBytes = new Uint8Array(expectedBuffer);

  if (!timingSafeEqualBytes(signatureBytes, expectedBytes)) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    payload.role !== 'owner' ||
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number' ||
    payload.exp <= now
  ) {
    return null;
  }

  return {
    role: 'owner',
    iat: payload.iat,
    exp: payload.exp,
  };
}

function isHttpsRequest(c: Context<HonoAppEnv>): boolean {
  const forwardedProto = c.req.header('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function extractRequestToken(c: Context<HonoAppEnv>): string | null {
  const cookieToken = getCookie(c, AUTH_COOKIE_NAME);
  if (cookieToken && cookieToken.trim()) {
    return cookieToken.trim();
  }
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return null;
}

export const authMiddleware: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const pathname = new URL(c.req.url).pathname;
  if (pathname === '/api/health' || pathname.startsWith('/api/auth/')) {
    return next();
  }

  const token = extractRequestToken(c);
  if (!token) {
    return c.json(
      { error: '请先输入访问密码登录一味独食', code: 'UNAUTHORIZED' },
      401
    );
  }

  const user = await verifySessionToken(token, getJwtSecret(c.env));
  if (!user) {
    return c.json(
      { error: '登录状态已过期，请重新登录', code: 'UNAUTHORIZED' },
      401
    );
  }

  c.set('authUser', user);
  return next();
};

export function createAuthRoutes(): Hono<HonoAppEnv> {
  const auth = new Hono<HonoAppEnv>();

  auth.post('/login', async (c) => {
    let body: { password?: unknown };
    try {
      body = (await c.req.json()) as { password?: unknown };
    } catch {
      return c.json({ error: '请求格式错误，请提供访问密码' }, 400);
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return c.json({ error: '请输入访问密码' }, 400);
    }

    const expectedPassword = getAppPassword(c.env);
    if (!timingSafeEqualString(password, expectedPassword)) {
      return c.json({ error: '访问密码不正确' }, 401);
    }

    const token = await signSessionToken(getJwtSecret(c.env), AUTH_TTL_SECONDS);
    setCookie(c, AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: AUTH_TTL_SECONDS,
      secure: isHttpsRequest(c),
    });

    const response: AuthSessionResponse = {
      authenticated: true,
      user: { role: 'owner' },
    };
    return c.json(response);
  });

  auth.post('/logout', (c) => {
    deleteCookie(c, AUTH_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttpsRequest(c),
    });
    const response: AuthSessionResponse = {
      authenticated: false,
    };
    return c.json(response);
  });

  auth.get('/me', async (c) => {
    const token = extractRequestToken(c);
    if (!token) {
      const response: AuthSessionResponse = { authenticated: false };
      return c.json(response);
    }

    const user = await verifySessionToken(token, getJwtSecret(c.env));
    if (!user) {
      const response: AuthSessionResponse = { authenticated: false };
      return c.json(response);
    }

    const response: AuthSessionResponse = {
      authenticated: true,
      user: { role: 'owner' },
    };
    return c.json(response);
  });

  return auth;
}
