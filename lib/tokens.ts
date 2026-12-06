import { randomInt } from 'node:crypto';

// Sin caracteres que se confunden al leer (0/O, 1/l/I).
const ALPHABET = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
export const TOKEN_LENGTH = 10;

/**
 * Token aleatorio para links (~58 bits: 56^10). Adivinar uno probando links
 * a 1.000 intentos por segundo tomaría millones de años.
 */
export function newToken(): string {
  let t = '';
  for (let i = 0; i < TOKEN_LENGTH; i++) t += ALPHABET[randomInt(ALPHABET.length)];
  return t;
}

/** Acepta los tokens nuevos (10) y los antiguos de 24 caracteres ya enviados. */
export function isTokenShape(t: string): boolean {
  return /^[A-Za-z0-9_-]{8,64}$/.test(t);
}
