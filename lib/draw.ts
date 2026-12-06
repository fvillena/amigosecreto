// Algoritmo del sorteo. Código puro (sin dependencias) para poder probarlo aislado.
//
// Reglas:
//  - Nadie se saca a sí mismo.
//  - Restricción "must": A le regala a B sí o sí.
//  - Restricción "forbid": A no puede regalarle a B (opcionalmente en ambos sentidos).
//  - No hay pares recíprocos (A→B y B→A), salvo que ambos sentidos estén forzados con "must".

export type Kind = 'must' | 'forbid';

export interface Restriction {
  giverId: string;
  receiverId: string;
  kind: Kind;
  bothWays: boolean;
}

/** giver -> receiver */
export type Assignment = Map<string, string>;

export interface Rules {
  ids: string[];
  forbid: Set<string>;
  mustOf: Map<string, string>; // giver -> receiver
  mustTo: Map<string, string>; // receiver -> giver
}

export type NameOf = (id: string) => string;

const k = (a: string, b: string) => `${a}>${b}`;

export type RulesResult = { ok: true; rules: Rules } | { ok: false; error: string };

export function buildRules(ids: string[], restrictions: Restriction[], nameOf: NameOf): RulesResult {
  const idSet = new Set(ids);
  const forbid = new Set<string>();
  const mustOf = new Map<string, string>();
  const mustTo = new Map<string, string>();

  for (const r of restrictions) {
    if (!idSet.has(r.giverId) || !idSet.has(r.receiverId)) continue;
    if (r.giverId === r.receiverId) continue;
    if (r.kind === 'forbid') {
      forbid.add(k(r.giverId, r.receiverId));
      if (r.bothWays) forbid.add(k(r.receiverId, r.giverId));
    }
  }

  for (const r of restrictions) {
    if (r.kind !== 'must') continue;
    if (!idSet.has(r.giverId) || !idSet.has(r.receiverId)) continue;
    const g = r.giverId;
    const t = r.receiverId;
    if (g === t) return { ok: false, error: `${nameOf(g)} no puede regalarse a sí mismo/a.` };
    const prevT = mustOf.get(g);
    if (prevT !== undefined && prevT !== t) {
      return {
        ok: false,
        error: `${nameOf(g)} tiene dos "sí o sí" distintos: ${nameOf(prevT)} y ${nameOf(t)}.`,
      };
    }
    const prevG = mustTo.get(t);
    if (prevG !== undefined && prevG !== g) {
      return {
        ok: false,
        error: `${nameOf(t)} está forzado/a como amigo secreto de dos personas: ${nameOf(prevG)} y ${nameOf(g)}.`,
      };
    }
    if (forbid.has(k(g, t))) {
      return {
        ok: false,
        error: `${nameOf(g)} tiene a la vez "sí o sí" y "no le puede salir" con ${nameOf(t)}.`,
      };
    }
    mustOf.set(g, t);
    mustTo.set(t, g);
  }

  return { ok: true, rules: { ids: [...ids], forbid, mustOf, mustTo } };
}

/** ¿g puede regalarle a r, ignorando el resto de la asignación? */
export function allowedStatic(rules: Rules, g: string, r: string): boolean {
  if (g === r) return false;
  if (rules.forbid.has(k(g, r))) return false;
  const m = rules.mustOf.get(g);
  if (m !== undefined && m !== r) return false;
  const mg = rules.mustTo.get(r);
  if (mg !== undefined && mg !== g) return false;
  return true;
}

function forcedPair(rules: Rules, a: string, b: string): boolean {
  return rules.mustOf.get(a) === b && rules.mustOf.get(b) === a;
}

/** Al agregar g→r, ¿se forma un par recíproco no permitido? */
function reciprocalOk(rules: Rules, assign: Assignment, g: string, r: string): boolean {
  if (assign.get(r) !== g) return true;
  return forcedPair(rules, g, r);
}

/** Lista de problemas de una asignación (vacía = válida). */
export function violations(rules: Rules, assign: Assignment, nameOf: NameOf): string[] {
  const out: string[] = [];
  const idSet = new Set(rules.ids);
  const receivedBy = new Map<string, string[]>();

  for (const g of rules.ids) {
    const r = assign.get(g);
    if (r === undefined || !idSet.has(r)) {
      out.push(`${nameOf(g)} no tiene a quién regalarle.`);
      continue;
    }
    receivedBy.set(r, [...(receivedBy.get(r) ?? []), g]);
    if (g === r) out.push(`${nameOf(g)} se regala a sí mismo/a.`);
    if (rules.forbid.has(k(g, r))) out.push(`A ${nameOf(g)} no le puede salir ${nameOf(r)}.`);
    const m = rules.mustOf.get(g);
    if (m !== undefined && m !== r) out.push(`A ${nameOf(g)} le debería salir ${nameOf(m)}.`);
  }
  for (const id of rules.ids) {
    const givers = receivedBy.get(id) ?? [];
    if (givers.length === 0) out.push(`Nadie le regala a ${nameOf(id)}.`);
    if (givers.length > 1) out.push(`${nameOf(id)} le sale a varias personas: ${givers.map(nameOf).join(', ')}.`);
  }
  const seen = new Set<string>();
  for (const g of rules.ids) {
    const r = assign.get(g);
    if (r === undefined || r === g || seen.has(g)) continue;
    if (assign.get(r) === g && !forcedPair(rules, g, r)) {
      out.push(`${nameOf(g)} y ${nameOf(r)} se regalan mutuamente.`);
      seen.add(r);
    }
  }
  return out;
}

export function isValid(rules: Rules, assign: Assignment): boolean {
  return violations(rules, assign, (id) => id).length === 0;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class SearchLimit extends Error {}

/**
 * Búsqueda con backtracking. Si se entrega `preferred`, intenta mantener esas
 * asignaciones y cambiar lo menos posible.
 * Devuelve la asignación, `null` si está probado que no hay solución, o lanza SearchLimit.
 */
function search(
  rules: Rules,
  preferred: Assignment | undefined,
  nodeLimit: number,
  rng: () => number,
): Assignment | null {
  const { ids } = rules;
  const assign: Assignment = new Map();
  const used = new Set<string>();
  const unassigned = new Set(ids);
  let nodes = 0;

  const domain = (g: string) =>
    ids.filter((r) => !used.has(r) && allowedStatic(rules, g, r) && reciprocalOk(rules, assign, g, r));

  const rec = (): boolean => {
    if (unassigned.size === 0) return true;
    if (++nodes > nodeLimit) throw new SearchLimit();

    let best: string | null = null;
    let bestDom: string[] = [];
    let bestKey = Infinity;
    for (const g of unassigned) {
      const d = domain(g);
      if (d.length === 0) return false;
      const pref = preferred?.get(g);
      const prefAvail = pref !== undefined && d.includes(pref);
      // Primero quienes perdieron su asignación anterior; luego por menor dominio.
      const key = (prefAvail ? 1_000_000 : 0) + d.length;
      if (key < bestKey) {
        bestKey = key;
        best = g;
        bestDom = d;
      }
    }
    const g = best as string;
    const pref = preferred?.get(g);
    const wanted = new Set<string>();
    if (preferred) {
      for (const o of unassigned) {
        if (o === g) continue;
        const p = preferred.get(o);
        if (p !== undefined) wanted.add(p);
      }
    }
    const score = (r: string) => (r === pref ? 0 : !wanted.has(r) ? 1 : 2);
    const values = shuffle(bestDom, rng).sort((a, b) => score(a) - score(b));

    unassigned.delete(g);
    for (const r of values) {
      assign.set(g, r);
      used.add(r);
      if (rec()) return true;
      assign.delete(g);
      used.delete(r);
    }
    unassigned.add(g);
    return false;
  };

  return rec() ? assign : null;
}

function diagnose(rules: Rules, nameOf: NameOf): string {
  const { ids } = rules;
  if (ids.length < 2) return 'Se necesitan al menos 2 participantes para sortear.';
  for (const g of ids) {
    if (!ids.some((r) => allowedStatic(rules, g, r))) {
      return `No hay nadie que le pueda salir a ${nameOf(g)} con las restricciones actuales.`;
    }
  }
  for (const r of ids) {
    if (!ids.some((g) => allowedStatic(rules, g, r))) {
      return `Nadie puede regalarle a ${nameOf(r)} con las restricciones actuales.`;
    }
  }
  if (ids.length === 2) {
    return 'Con 2 participantes solo pueden regalarse mutuamente, y los pares recíprocos no están permitidos. Fuerza ambos sentidos con "sí o sí" o agrega más gente.';
  }
  return 'No existe un sorteo que cumpla todas las restricciones. Prueba quitando alguna.';
}

export type DrawResult = { ok: true; assignment: Assignment } | { ok: false; error: string };

/** Sorteo nuevo, uniforme entre las asignaciones válidas cuando es posible. */
export function draw(rules: Rules, nameOf: NameOf, rng: () => number = Math.random): DrawResult {
  const { ids } = rules;
  if (ids.length < 2) return { ok: false, error: diagnose(rules, nameOf) };

  // 1) Muestreo por rechazo: rápido y uniforme cuando hay pocas restricciones.
  const freeGivers = ids.filter((g) => !rules.mustOf.has(g));
  const freeReceivers = ids.filter((r) => !rules.mustTo.has(r));
  for (let attempt = 0; attempt < 3000; attempt++) {
    const assign: Assignment = new Map(rules.mustOf);
    const perm = shuffle(freeReceivers, rng);
    freeGivers.forEach((g, i) => assign.set(g, perm[i]));
    if (isValid(rules, assign)) return { ok: true, assignment: assign };
  }

  // 2) Búsqueda exhaustiva (con restricciones muy apretadas).
  try {
    const res = search(rules, undefined, 500_000, rng);
    if (res) return { ok: true, assignment: res };
    return { ok: false, error: diagnose(rules, nameOf) };
  } catch (e) {
    if (e instanceof SearchLimit) {
      return { ok: false, error: 'No se encontró un sorteo válido a tiempo. Revisa las restricciones.' };
    }
    throw e;
  }
}

export type RepairResult =
  | { ok: true; assignment: Assignment; changed: string[] }
  | { ok: false; error: string };

/**
 * Ajuste mínimo: parte de la asignación actual y cambia lo menos posible para
 * que vuelva a ser válida (por ejemplo, tras agregar o quitar personas).
 * `changed` son los que tenían asignación y ahora tienen otra.
 */
export function repair(
  rules: Rules,
  current: Assignment,
  nameOf: NameOf,
  rng: () => number = Math.random,
): RepairResult {
  const idSet = new Set(rules.ids);
  const preferred: Assignment = new Map();
  for (const [g, r] of current) if (idSet.has(g) && idSet.has(r)) preferred.set(g, r);

  if (isValid(rules, preferred)) return { ok: true, assignment: preferred, changed: [] };

  const changedOf = (a: Assignment) =>
    [...preferred.keys()].filter((g) => a.get(g) !== preferred.get(g));

  let best: Assignment | null = null;
  let bestChanges = Infinity;
  let provedImpossible = false;
  for (let attempt = 0; attempt < 25 && bestChanges > 0; attempt++) {
    try {
      const res = search(rules, preferred, 20_000, rng);
      if (!res) {
        provedImpossible = true;
        break;
      }
      const c = changedOf(res).length;
      if (c < bestChanges) {
        best = res;
        bestChanges = c;
      }
    } catch (e) {
      if (!(e instanceof SearchLimit)) throw e;
    }
  }
  if (best) return { ok: true, assignment: best, changed: changedOf(best) };
  if (provedImpossible) return { ok: false, error: diagnose(rules, nameOf) };

  const fresh = draw(rules, nameOf, rng);
  if (!fresh.ok) return fresh;
  return { ok: true, assignment: fresh.assignment, changed: changedOf(fresh.assignment) };
}
