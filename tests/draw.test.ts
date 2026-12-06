import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRules, draw, repair, isValid, type Restriction } from '../lib/draw.ts';

const names = (n: number) => Array.from({ length: n }, (_, i) => `P${i}`);
const nameOf = (id: string) => id;
const rulesFor = (ids: string[], rs: Restriction[] = []) => {
  const r = buildRules(ids, rs, nameOf);
  if (!r.ok) throw new Error(r.error);
  return r.rules;
};

test('sorteos válidos sin restricciones, sin recíprocos', () => {
  for (const n of [3, 4, 5, 10, 40]) {
    const rules = rulesFor(names(n));
    for (let i = 0; i < 50; i++) {
      const d = draw(rules, nameOf);
      assert.ok(d.ok);
      assert.ok(isValid(rules, d.assignment));
      for (const [g, r] of d.assignment) assert.notEqual(d.assignment.get(r), g);
    }
  }
});

test('2 personas: imposible salvo forzar ambos sentidos', () => {
  const d = draw(rulesFor(['A', 'B']), nameOf);
  assert.equal(d.ok, false);
  const forced = rulesFor(['A', 'B'], [
    { giverId: 'A', receiverId: 'B', kind: 'must', bothWays: false },
    { giverId: 'B', receiverId: 'A', kind: 'must', bothWays: false },
  ]);
  const d2 = draw(forced, nameOf);
  assert.ok(d2.ok);
});

test('trampa forzada recíproca gana a la regla de no recíprocos', () => {
  const rules = rulesFor(names(5), [
    { giverId: 'P0', receiverId: 'P1', kind: 'must', bothWays: false },
    { giverId: 'P1', receiverId: 'P0', kind: 'must', bothWays: false },
  ]);
  for (let i = 0; i < 30; i++) {
    const d = draw(rules, nameOf);
    assert.ok(d.ok);
    assert.equal(d.assignment.get('P0'), 'P1');
    assert.equal(d.assignment.get('P1'), 'P0');
  }
});

test('must y forbid (mutuo) se respetan', () => {
  const rules = rulesFor(names(6), [
    { giverId: 'P0', receiverId: 'P3', kind: 'must', bothWays: false },
    { giverId: 'P1', receiverId: 'P2', kind: 'forbid', bothWays: true },
  ]);
  for (let i = 0; i < 100; i++) {
    const d = draw(rules, nameOf);
    assert.ok(d.ok);
    assert.equal(d.assignment.get('P0'), 'P3');
    assert.notEqual(d.assignment.get('P1'), 'P2');
    assert.notEqual(d.assignment.get('P2'), 'P1');
  }
});

test('restricciones contradictorias se detectan', () => {
  const r = buildRules(['A', 'B', 'C'], [
    { giverId: 'A', receiverId: 'B', kind: 'must', bothWays: false },
    { giverId: 'A', receiverId: 'C', kind: 'must', bothWays: false },
  ], nameOf);
  assert.equal(r.ok, false);
  const rules = rulesFor(['A', 'B', 'C', 'D'], [
    { giverId: 'A', receiverId: 'B', kind: 'forbid', bothWays: false },
    { giverId: 'A', receiverId: 'C', kind: 'forbid', bothWays: false },
    { giverId: 'A', receiverId: 'D', kind: 'forbid', bothWays: false },
  ]);
  const d = draw(rules, nameOf);
  assert.equal(d.ok, false);
  if (!d.ok) assert.match(d.error, /A/);
});

test('restricciones muy apretadas: hay exactamente una solución', () => {
  // Sólo el ciclo P0→P1→P2→P3→P4→P0 es posible
  const ids = names(5);
  const rs: Restriction[] = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    if (i !== j && j !== (i + 1) % 5) rs.push({ giverId: ids[i], receiverId: ids[j], kind: 'forbid', bothWays: false });
  }
  const d = draw(rulesFor(ids, rs), nameOf);
  assert.ok(d.ok);
  for (let i = 0; i < 5; i++) assert.equal(d.assignment.get(ids[i]), ids[(i + 1) % 5]);
});

test('ajuste mínimo al agregar una persona: cambia 1 asignación', () => {
  for (let t = 0; t < 30; t++) {
    const ids = names(8);
    const rules = rulesFor(ids);
    const d = draw(rules, nameOf);
    assert.ok(d.ok);
    const rules2 = rulesFor([...ids, 'NEW']);
    const r = repair(rules2, d.assignment, nameOf);
    assert.ok(r.ok);
    assert.ok(isValid(rules2, r.assignment));
    assert.equal(r.changed.length, 1, `cambios: ${r.changed}`);
  }
});

test('ajuste mínimo al quitar una persona: cambia ≤1 (o 2 si se forma recíproco)', () => {
  for (let t = 0; t < 30; t++) {
    const ids = names(8);
    const d = draw(rulesFor(ids), nameOf);
    assert.ok(d.ok);
    const rules2 = rulesFor(ids.filter((x) => x !== 'P3'));
    const r = repair(rules2, d.assignment, nameOf);
    assert.ok(r.ok);
    assert.ok(isValid(rules2, r.assignment));
    assert.ok(r.changed.length <= 2, `cambios: ${r.changed}`);
  }
});

test('ajuste ante una nueva restricción conserva la mayoría', () => {
  for (let t = 0; t < 30; t++) {
    const ids = names(10);
    const d = draw(rulesFor(ids), nameOf);
    assert.ok(d.ok);
    const g = 'P0';
    const r0 = d.assignment.get(g)!;
    const rules2 = rulesFor(ids, [{ giverId: g, receiverId: r0, kind: 'forbid', bothWays: false }]);
    const r = repair(rules2, d.assignment, nameOf);
    assert.ok(r.ok);
    assert.ok(isValid(rules2, r.assignment));
    assert.ok(r.changed.length <= 3, `cambios: ${r.changed.length}`);
  }
});
