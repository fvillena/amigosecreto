import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newToken, isTokenShape, TOKEN_LENGTH } from '../lib/tokens.ts';

test('tokens nuevos: cortos, sin ambiguos, únicos', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20000; i++) {
    const t = newToken();
    assert.equal(t.length, TOKEN_LENGTH);
    assert.match(t, /^[2-9a-km-zA-HJ-NP-Z]+$/);
    assert.ok(isTokenShape(t));
    seen.add(t);
  }
  assert.equal(seen.size, 20000);
});

test('tokens antiguos de 24 caracteres siguen siendo válidos', () => {
  assert.ok(isTokenShape('TmZvieo7oDa_9l7JHUT8V6W8'));
  assert.ok(!isTokenShape('abc'));
  assert.ok(!isTokenShape('../../etc/passwd'));
});
