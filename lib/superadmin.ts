import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'sa_session';
const MAX_AGE = 60 * 60 * 12; // 12 horas

export function superadminEnabled(): boolean {
  return Boolean(process.env.SUPERADMIN_USER && process.env.SUPERADMIN_PASSWORD && secret());
}

function secret(): string {
  return process.env.SESSION_SECRET ?? '';
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHmac('sha256', 'cmp').update(a).digest();
  const hb = createHmac('sha256', 'cmp').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkCredentials(user: string, password: string): boolean {
  if (!superadminEnabled()) return false;
  const okUser = safeEqual(user, process.env.SUPERADMIN_USER as string);
  const okPass = safeEqual(password, process.env.SUPERADMIN_PASSWORD as string);
  return okUser && okPass;
}

export async function startSession() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `superadmin.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'false' ? false : process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isSuperadmin(): Promise<boolean> {
  if (!superadminEnabled()) return false;
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return false;
  const i = v.lastIndexOf('.');
  if (i < 0) return false;
  const payload = v.slice(0, i);
  const sig = v.slice(i + 1);
  if (!safeEqual(sig, sign(payload))) return false;
  const exp = Number(payload.split('.')[1]);
  return Number.isFinite(exp) && exp > Date.now() / 1000;
}
