import { randomBytes } from 'node:crypto';

/** Token aleatorio de 144 bits, seguro para URLs. */
export function newToken(): string {
  return randomBytes(18).toString('base64url');
}

export function isTokenShape(t: string): boolean {
  return /^[A-Za-z0-9_-]{16,64}$/.test(t);
}
