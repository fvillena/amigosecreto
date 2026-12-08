import 'server-only';
import type pg from 'pg';
import { pool, withTx, type Db } from './db';
import { newToken, isTokenShape } from './tokens';
import {
  buildRules,
  draw,
  repair,
  violations,
  type Assignment,
  type Restriction as RuleRestriction,
} from './draw';

// ---------- Tipos ----------

export interface Game {
  id: string;
  name: string;
  eventDate: string | null; // YYYY-MM-DD
  eventTime: string | null; // HH:MM
  location: string;
  budget: string;
  message: string;
  adminToken: string;
  drawnAt: Date | null;
  createdAt: Date;
}

export interface WishItem {
  id: string;
  text: string;
  url: string;
  price: string;
}

export interface Participant {
  id: string;
  gameId: string;
  name: string;
  token: string;
  isAdmin: boolean;
  notes: string;
  receiverId: string | null;
  firstSeenAt: Date | null;
  lastSeenAt: Date | null;
  items: WishItem[];
}

export interface Restriction {
  id: string;
  giverId: string;
  receiverId: string;
  kind: 'must' | 'forbid';
  bothWays: boolean;
}

export interface AdminView {
  game: Game;
  participants: Participant[];
  restrictions: Restriction[];
  problems: string[]; // problemas del sorteo actual frente a las reglas
  rulesError: string | null;
}

export class UserError extends Error {}

// ---------- Límites y normalización ----------

export const LIMITS = {
  name: 80,
  gameName: 120,
  location: 200,
  budget: 100,
  message: 2000,
  notes: 2000,
  itemText: 300,
  itemUrl: 1000,
  itemPrice: 60,
  items: 30,
  participants: 200,
};

export function clean(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function cleanMultiline(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

export function cleanUrl(v: unknown): string {
  const s = String(v ?? '').trim().slice(0, LIMITS.itemUrl);
  if (!s) return '';
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

// ---------- Mapeo de filas ----------

const GAME_COLS = `id, name, event_date, to_char(event_time, 'HH24:MI') AS event_time, location, budget,
  message, admin_token, drawn_at, created_at`;

function mapGame(r: Record<string, unknown>): Game {
  return {
    id: r.id as string,
    name: r.name as string,
    eventDate: (r.event_date as string | null) ?? null,
    eventTime: (r.event_time as string | null) ?? null,
    location: r.location as string,
    budget: r.budget as string,
    message: r.message as string,
    adminToken: r.admin_token as string,
    drawnAt: (r.drawn_at as Date | null) ?? null,
    createdAt: r.created_at as Date,
  };
}

function mapParticipant(r: Record<string, unknown>): Participant {
  return {
    id: r.id as string,
    gameId: r.game_id as string,
    name: r.name as string,
    token: r.token as string,
    isAdmin: r.is_admin as boolean,
    notes: r.notes as string,
    receiverId: (r.receiver_id as string | null) ?? null,
    firstSeenAt: (r.first_seen_at as Date | null) ?? null,
    lastSeenAt: (r.last_seen_at as Date | null) ?? null,
    items: [],
  };
}

async function loadItems(db: Db, participantIds: string[]): Promise<Map<string, WishItem[]>> {
  const map = new Map<string, WishItem[]>();
  if (participantIds.length === 0) return map;
  const { rows } = await db.query(
    `SELECT id, participant_id, text, url, price FROM wish_items
     WHERE participant_id = ANY($1::uuid[]) ORDER BY position, id`,
    [participantIds],
  );
  for (const r of rows) {
    const list = map.get(r.participant_id) ?? [];
    list.push({ id: r.id, text: r.text, url: r.url, price: r.price });
    map.set(r.participant_id, list);
  }
  return map;
}

async function getGameRow(db: Db, adminToken: string, lock = false): Promise<Game | null> {
  if (!isTokenShape(adminToken)) return null;
  const { rows } = await db.query(
    `SELECT ${GAME_COLS} FROM games WHERE admin_token = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [adminToken],
  );
  return rows[0] ? mapGame(rows[0]) : null;
}

async function requireGame(db: Db, adminToken: string, lock = false): Promise<Game> {
  const g = await getGameRow(db, adminToken, lock);
  if (!g) throw new UserError('Juego no encontrado.');
  return g;
}

async function loadParticipants(db: Db, gameId: string): Promise<Participant[]> {
  const { rows } = await db.query(
    `SELECT * FROM participants WHERE game_id = $1 ORDER BY is_admin DESC, created_at, name`,
    [gameId],
  );
  const ps = rows.map(mapParticipant);
  const items = await loadItems(
    db,
    ps.map((p) => p.id),
  );
  for (const p of ps) p.items = items.get(p.id) ?? [];
  return ps;
}

async function loadRestrictions(db: Db, gameId: string): Promise<Restriction[]> {
  const { rows } = await db.query(
    `SELECT id, giver_id, receiver_id, kind, both_ways FROM restrictions
     WHERE game_id = $1 ORDER BY created_at`,
    [gameId],
  );
  return rows.map((r) => ({
    id: r.id,
    giverId: r.giver_id,
    receiverId: r.receiver_id,
    kind: r.kind,
    bothWays: r.both_ways,
  }));
}

function toRuleRestrictions(rs: Restriction[]): RuleRestriction[] {
  return rs.map(({ giverId, receiverId, kind, bothWays }) => ({ giverId, receiverId, kind, bothWays }));
}

function currentAssignment(ps: Participant[]): Assignment {
  const a: Assignment = new Map();
  for (const p of ps) if (p.receiverId) a.set(p.id, p.receiverId);
  return a;
}

async function saveAssignment(c: pg.PoolClient, gameId: string, a: Assignment) {
  await c.query('UPDATE participants SET receiver_id = NULL WHERE game_id = $1', [gameId]);
  const givers = [...a.keys()];
  const receivers = givers.map((g) => a.get(g) as string);
  if (givers.length) {
    await c.query(
      `UPDATE participants p SET receiver_id = v.r
       FROM unnest($1::uuid[], $2::uuid[]) AS v(g, r)
       WHERE p.id = v.g AND p.game_id = $3`,
      [givers, receivers, gameId],
    );
  }
}

// ---------- Lecturas ----------

export async function getAdminView(adminToken: string): Promise<AdminView | null> {
  const game = await getGameRow(pool, adminToken);
  if (!game) return null;
  const [participants, restrictions] = await Promise.all([
    loadParticipants(pool, game.id),
    loadRestrictions(pool, game.id),
  ]);
  const nameOf = nameLookup(participants);
  const rr = buildRules(
    participants.map((p) => p.id),
    toRuleRestrictions(restrictions),
    nameOf,
  );
  let problems: string[] = [];
  if (game.drawnAt && rr.ok) problems = violations(rr.rules, currentAssignment(participants), nameOf);
  return { game, participants, restrictions, problems, rulesError: rr.ok ? null : rr.error };
}

export interface ParticipantView {
  game: Game;
  me: Participant;
  receiver: Participant | null;
}

export async function getParticipantView(token: string): Promise<ParticipantView | null> {
  if (!isTokenShape(token)) return null;
  const { rows } = await pool.query('SELECT * FROM participants WHERE token = $1', [token]);
  if (!rows[0]) return null;
  return buildParticipantView(mapParticipant(rows[0]));
}

/** Vista de un participante para el admin (editar sus sugerencias). */
export async function getParticipantViewForAdmin(adminToken: string, participantId: string) {
  const game = await getGameRow(pool, adminToken);
  if (!game || !isUuid(participantId)) return null;
  const { rows } = await pool.query('SELECT * FROM participants WHERE id = $1 AND game_id = $2', [
    participantId,
    game.id,
  ]);
  if (!rows[0]) return null;
  return buildParticipantView(mapParticipant(rows[0]));
}

async function buildParticipantView(me: Participant): Promise<ParticipantView> {
  const g = await pool.query(`SELECT ${GAME_COLS} FROM games WHERE id = $1`, [me.gameId]);
  const game = mapGame(g.rows[0]);
  let receiver: Participant | null = null;
  if (game.drawnAt && me.receiverId) {
    const r = await pool.query('SELECT * FROM participants WHERE id = $1', [me.receiverId]);
    if (r.rows[0]) receiver = mapParticipant(r.rows[0]);
  }
  const items = await loadItems(
    pool,
    [me.id, receiver?.id].filter(Boolean) as string[],
  );
  me.items = items.get(me.id) ?? [];
  if (receiver) receiver.items = items.get(receiver.id) ?? [];
  return { game, me, receiver };
}

export async function markSeen(token: string): Promise<void> {
  if (!isTokenShape(token)) return;
  await pool.query(
    `UPDATE participants SET first_seen_at = COALESCE(first_seen_at, now()), last_seen_at = now()
     WHERE token = $1`,
    [token],
  );
}

// ---------- Utilidades ----------

export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function nameLookup(ps: { id: string; name: string }[]) {
  const m = new Map(ps.map((p) => [p.id, p.name]));
  return (id: string) => m.get(id) ?? '¿?';
}

async function assertUniqueName(c: Db, gameId: string, name: string, exceptId?: string) {
  const { rows } = await c.query(
    `SELECT 1 FROM participants WHERE game_id = $1 AND lower(name) = lower($2) AND id <> COALESCE($3::uuid, '00000000-0000-0000-0000-000000000000')`,
    [gameId, name, exceptId ?? null],
  );
  if (rows.length) throw new UserError(`Ya hay alguien llamado "${name}" en este juego.`);
}

async function touch(c: Db, gameId: string) {
  await c.query('UPDATE games SET updated_at = now() WHERE id = $1', [gameId]);
}

/** Si el juego ya está sorteado, hace un ajuste mínimo. Devuelve los nombres afectados. */
async function repairIfDrawn(c: pg.PoolClient, game: Game): Promise<string[]> {
  if (!game.drawnAt) return [];
  const ps = await loadParticipants(c, game.id);
  const rs = await loadRestrictions(c, game.id);
  const nameOf = nameLookup(ps);
  const rr = buildRules(
    ps.map((p) => p.id),
    toRuleRestrictions(rs),
    nameOf,
  );
  if (!rr.ok) throw new UserError(rr.error);
  const res = repair(rr.rules, currentAssignment(ps), nameOf);
  if (!res.ok) throw new UserError(`No se pudo ajustar el sorteo: ${res.error}`);
  await saveAssignment(c, game.id, res.assignment);
  return res.changed.map(nameOf);
}

function changedMessage(changed: string[]): string {
  if (changed.length === 0) return '';
  return ` Se ajustó el sorteo: cambió a quién le regala ${changed.join(', ')}. Avísales que revisen su link.`;
}

// ---------- Escrituras: juego ----------

export async function createGame(name: string, adminName: string): Promise<string> {
  const gName = clean(name, LIMITS.gameName);
  const aName = clean(adminName, LIMITS.name);
  if (!gName) throw new UserError('Ponle un nombre al juego.');
  if (!aName) throw new UserError('Escribe tu nombre.');
  const adminToken = newToken();
  await withTx(async (c) => {
    const g = await c.query('INSERT INTO games (name, admin_token) VALUES ($1, $2) RETURNING id', [
      gName,
      adminToken,
    ]);
    await c.query('INSERT INTO participants (game_id, name, token, is_admin) VALUES ($1, $2, $3, true)', [
      g.rows[0].id,
      aName,
      newToken(),
    ]);
  });
  return adminToken;
}

export interface GameDetails {
  name: string;
  eventDate: string;
  eventTime: string;
  location: string;
  budget: string;
  message: string;
}

export async function updateGame(adminToken: string, d: GameDetails) {
  const name = clean(d.name, LIMITS.gameName);
  if (!name) throw new UserError('El juego necesita un nombre.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d.eventDate) ? d.eventDate : null;
  const time = /^\d{2}:\d{2}$/.test(d.eventTime) ? d.eventTime : null;
  const game = await requireGame(pool, adminToken);
  await pool.query(
    `UPDATE games SET name=$2, event_date=$3, event_time=$4, location=$5, budget=$6, message=$7, updated_at=now()
     WHERE id=$1`,
    [
      game.id,
      name,
      date,
      time,
      clean(d.location, LIMITS.location),
      clean(d.budget, LIMITS.budget),
      cleanMultiline(d.message, LIMITS.message),
    ],
  );
}

export async function deleteGame(adminToken: string) {
  const game = await requireGame(pool, adminToken);
  await pool.query('DELETE FROM games WHERE id = $1', [game.id]);
}

// ---------- Escrituras: participantes ----------

export async function addParticipants(adminToken: string, rawNames: string[]): Promise<string> {
  const names = rawNames.map((n) => clean(n, LIMITS.name)).filter(Boolean);
  if (names.length === 0) throw new UserError('Escribe al menos un nombre.');
  const lower = names.map((n) => n.toLowerCase());
  const dup = names.find((n, i) => lower.indexOf(n.toLowerCase()) !== i);
  if (dup) throw new UserError(`"${dup}" está repetido.`);

  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const count = await c.query('SELECT count(*)::int AS n FROM participants WHERE game_id = $1', [game.id]);
    if (count.rows[0].n + names.length > LIMITS.participants) {
      throw new UserError(`Máximo ${LIMITS.participants} participantes por juego.`);
    }
    for (const n of names) {
      await assertUniqueName(c, game.id, n);
      await c.query('INSERT INTO participants (game_id, name, token) VALUES ($1, $2, $3)', [
        game.id,
        n,
        newToken(),
      ]);
    }
    const changed = await repairIfDrawn(c, game);
    await touch(c, game.id);
    const what = names.length === 1 ? `Se agregó a ${names[0]}.` : `Se agregaron ${names.length} personas.`;
    return what + changedMessage(changed);
  });
}

async function requireParticipant(c: Db, game: Game, participantId: string): Promise<Participant> {
  if (!isUuid(participantId)) throw new UserError('Participante no encontrado.');
  const { rows } = await c.query('SELECT * FROM participants WHERE id = $1 AND game_id = $2', [
    participantId,
    game.id,
  ]);
  if (!rows[0]) throw new UserError('Participante no encontrado.');
  return mapParticipant(rows[0]);
}

export async function renameParticipant(adminToken: string, participantId: string, rawName: string) {
  const name = clean(rawName, LIMITS.name);
  if (!name) throw new UserError('El nombre no puede quedar vacío.');
  await withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    await requireParticipant(c, game, participantId);
    await assertUniqueName(c, game.id, name, participantId);
    await c.query('UPDATE participants SET name = $2 WHERE id = $1', [participantId, name]);
  });
}

export async function removeParticipant(adminToken: string, participantId: string): Promise<string> {
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const p = await requireParticipant(c, game, participantId);
    if (p.isAdmin) throw new UserError('No se puede eliminar al administrador del juego.');
    await c.query('DELETE FROM participants WHERE id = $1', [p.id]);
    const changed = await repairIfDrawn(c, game);
    await touch(c, game.id);
    return `Se eliminó a ${p.name}.` + changedMessage(changed);
  });
}

export async function regenerateParticipantToken(adminToken: string, participantId: string): Promise<string> {
  const game = await requireGame(pool, adminToken);
  const p = await requireParticipant(pool, game, participantId);
  await pool.query('UPDATE participants SET token = $2 WHERE id = $1', [p.id, newToken()]);
  return `Nuevo link para ${p.name}. El anterior ya no funciona.`;
}

/**
 * Regenera todos los links del juego: el de admin y los de cada participante.
 * Los anteriores dejan de funcionar. Se reinicia el estado "abrió su link"
 * para saber quién ya abrió su link nuevo. Devuelve el nuevo token de admin.
 */
export async function regenerateAllTokens(adminToken: string): Promise<string> {
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const { rows } = await c.query('SELECT id FROM participants WHERE game_id = $1', [game.id]);
    for (const r of rows) {
      await c.query(
        'UPDATE participants SET token = $2, first_seen_at = NULL, last_seen_at = NULL WHERE id = $1',
        [r.id, newToken()],
      );
    }
    const newAdmin = newToken();
    await c.query('UPDATE games SET admin_token = $2, updated_at = now() WHERE id = $1', [game.id, newAdmin]);
    return newAdmin;
  });
}

// ---------- Escrituras: sugerencias ----------

export interface WishInput {
  text: string;
  url: string;
  price?: string;
}

async function writeWishes(participantId: string, items: WishInput[], notes: string) {
  const cleanItems = items
    .map((i) => ({
      text: clean(i.text, LIMITS.itemText),
      url: cleanUrl(i.url),
      price: clean(i.price, LIMITS.itemPrice),
    }))
    .filter((i) => i.text || i.url)
    .map((i) => ({ ...i, text: i.text || 'Sugerencia' }))
    .slice(0, LIMITS.items);
  await withTx(async (c) => {
    await c.query('UPDATE participants SET notes = $2 WHERE id = $1', [
      participantId,
      cleanMultiline(notes, LIMITS.notes),
    ]);
    await c.query('DELETE FROM wish_items WHERE participant_id = $1', [participantId]);
    for (const [idx, it] of cleanItems.entries()) {
      await c.query(
        'INSERT INTO wish_items (participant_id, text, url, price, position) VALUES ($1, $2, $3, $4, $5)',
        [participantId, it.text, it.url, it.price, idx],
      );
    }
  });
}

export async function saveWishesByToken(token: string, items: WishInput[], notes: string) {
  if (!isTokenShape(token)) throw new UserError('Link inválido.');
  const { rows } = await pool.query('SELECT id FROM participants WHERE token = $1', [token]);
  if (!rows[0]) throw new UserError('Link inválido o regenerado. Pide el link nuevo al administrador.');
  await writeWishes(rows[0].id, items, notes);
}

export async function saveWishesByAdmin(
  adminToken: string,
  participantId: string,
  items: WishInput[],
  notes: string,
) {
  const game = await requireGame(pool, adminToken);
  await requireParticipant(pool, game, participantId);
  await writeWishes(participantId, items, notes);
}

// ---------- Escrituras: restricciones ----------

export async function addRestriction(
  adminToken: string,
  giverId: string,
  receiverId: string,
  kind: string,
  bothWays: boolean,
): Promise<string> {
  if (kind !== 'must' && kind !== 'forbid') throw new UserError('Tipo de restricción inválido.');
  if (giverId === receiverId) throw new UserError('Elige dos personas distintas.');
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const g = await requireParticipant(c, game, giverId);
    const r = await requireParticipant(c, game, receiverId);
    const ps = await loadParticipants(c, game.id);
    const existing = await loadRestrictions(c, game.id);
    const candidate: Restriction = {
      id: 'new',
      giverId: g.id,
      receiverId: r.id,
      kind,
      bothWays: kind === 'forbid' && bothWays,
    };
    if (existing.some((e) => coversRestriction(e, candidate))) {
      throw new UserError('Esa regla ya existe.');
    }
    const rr = buildRules(
      ps.map((p) => p.id),
      toRuleRestrictions([...existing, candidate]),
      nameLookup(ps),
    );
    if (!rr.ok) throw new UserError(rr.error);
    // Una regla más amplia reemplaza a las que ya cubre (ej. "en ambos sentidos" sobre una de un sentido).
    const redundant = existing.filter((e) => coversRestriction(candidate, e)).map((e) => e.id);
    if (redundant.length) {
      await c.query('DELETE FROM restrictions WHERE game_id = $1 AND id = ANY($2::uuid[])', [game.id, redundant]);
    }
    await c.query(
      'INSERT INTO restrictions (game_id, giver_id, receiver_id, kind, both_ways) VALUES ($1,$2,$3,$4,$5)',
      [game.id, g.id, r.id, kind, candidate.bothWays],
    );
    await touch(c, game.id);
    if (!game.drawnAt) return 'Restricción agregada.';
    if (!violations(rr.rules, currentAssignment(ps), (x) => x).length) {
      return 'Restricción agregada. El sorteo actual ya la cumple.';
    }
    // El sorteo no la cumple: se ajusta con cambios mínimos. Si no hay forma, se revierte todo.
    let changed: string[];
    try {
      changed = await repairIfDrawn(c, game);
    } catch (err) {
      if (err instanceof UserError) {
        throw new UserError(
          `No se agregó la regla porque no quedaría ningún sorteo posible: ${err.message.replace(/^No se pudo ajustar el sorteo: /, '')}`,
        );
      }
      throw err;
    }
    return `Restricción agregada.${changedMessage(changed)}`;
  });
}

/** ¿La regla `e` ya cubre todo lo que pide `c`? (para no guardar reglas repetidas) */
function coversRestriction(e: Restriction, c: Restriction): boolean {
  if (e.kind !== c.kind) return false;
  const same = e.giverId === c.giverId && e.receiverId === c.receiverId;
  if (c.kind === 'must') return same;
  const reversed = e.giverId === c.receiverId && e.receiverId === c.giverId;
  if (e.bothWays) return same || reversed;
  return same && !c.bothWays;
}

export async function removeRestriction(adminToken: string, restrictionId: string) {
  if (!isUuid(restrictionId)) throw new UserError('Restricción no encontrada.');
  const game = await requireGame(pool, adminToken);
  await pool.query('DELETE FROM restrictions WHERE id = $1 AND game_id = $2', [restrictionId, game.id]);
}

// ---------- Escrituras: sorteo ----------

export async function runDraw(adminToken: string): Promise<string> {
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const ps = await loadParticipants(c, game.id);
    const rs = await loadRestrictions(c, game.id);
    const nameOf = nameLookup(ps);
    const rr = buildRules(
      ps.map((p) => p.id),
      toRuleRestrictions(rs),
      nameOf,
    );
    if (!rr.ok) throw new UserError(rr.error);
    const res = draw(rr.rules, nameOf);
    if (!res.ok) throw new UserError(res.error);
    await saveAssignment(c, game.id, res.assignment);
    await c.query('UPDATE games SET drawn_at = now(), updated_at = now() WHERE id = $1', [game.id]);
    return game.drawnAt ? 'Se volvió a sortear todo.' : '¡Sorteo realizado!';
  });
}

export async function adjustDraw(adminToken: string): Promise<string> {
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    if (!game.drawnAt) throw new UserError('Todavía no se ha sorteado.');
    const changed = await repairIfDrawn(c, game);
    await touch(c, game.id);
    return changed.length ? changedMessage(changed).trim() : 'El sorteo ya cumplía todas las reglas.';
  });
}

export async function clearDraw(adminToken: string) {
  await withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    await c.query('UPDATE participants SET receiver_id = NULL WHERE game_id = $1', [game.id]);
    await c.query('UPDATE games SET drawn_at = NULL, updated_at = now() WHERE id = $1', [game.id]);
  });
}

/** Edición manual de asignaciones. Debe quedar una asignación completa (cada uno da y recibe una vez). */
export async function setAssignments(adminToken: string, pairs: Record<string, string>): Promise<string> {
  return withTx(async (c) => {
    const game = await requireGame(c, adminToken, true);
    const ps = await loadParticipants(c, game.id);
    const ids = new Set(ps.map((p) => p.id));
    const nameOf = nameLookup(ps);
    const a: Assignment = new Map();
    const received = new Map<string, string>();
    for (const p of ps) {
      const r = pairs[p.id];
      if (!r || !ids.has(r)) throw new UserError(`Falta elegir a quién le regala ${p.name}.`);
      if (r === p.id) throw new UserError(`${p.name} no puede regalarse a sí mismo/a.`);
      const prev = received.get(r);
      if (prev) throw new UserError(`${nameOf(r)} quedó asignado/a a ${nameOf(prev)} y a ${p.name}.`);
      received.set(r, p.id);
      a.set(p.id, r);
    }
    await saveAssignment(c, game.id, a);
    await c.query('UPDATE games SET drawn_at = COALESCE(drawn_at, now()), updated_at = now() WHERE id = $1', [
      game.id,
    ]);
    const rs = await loadRestrictions(c, game.id);
    const rr = buildRules([...ids], toRuleRestrictions(rs), nameOf);
    const probs = rr.ok ? violations(rr.rules, a, nameOf) : [];
    return probs.length
      ? `Asignaciones guardadas, pero no cumplen todas las reglas: ${probs.join(' ')}`
      : 'Asignaciones guardadas.';
  });
}

// ---------- Links guardados en el navegador ("Tus juegos") ----------

export interface StoredLinkStatus {
  token: string;
  kind: 'admin' | 'p';
  gameName: string;
  personName: string | null;
}

/** Devuelve solo los links que siguen siendo válidos, con nombres actualizados. */
export async function checkLinks(links: { kind: string; token: string }[]): Promise<StoredLinkStatus[]> {
  const admin = links.filter((l) => l.kind === 'admin' && isTokenShape(l.token)).map((l) => l.token).slice(0, 50);
  const part = links.filter((l) => l.kind === 'p' && isTokenShape(l.token)).map((l) => l.token).slice(0, 50);
  const out: StoredLinkStatus[] = [];
  if (admin.length) {
    const { rows } = await pool.query(
      `SELECT g.admin_token, g.name,
              (SELECT name FROM participants WHERE game_id = g.id AND is_admin LIMIT 1) AS admin_name
       FROM games g WHERE g.admin_token = ANY($1::text[])`,
      [admin],
    );
    for (const r of rows) out.push({ token: r.admin_token, kind: 'admin', gameName: r.name, personName: r.admin_name });
  }
  if (part.length) {
    const { rows } = await pool.query(
      `SELECT p.token, p.name, g.name AS game_name
       FROM participants p JOIN games g ON g.id = p.game_id WHERE p.token = ANY($1::text[])`,
      [part],
    );
    for (const r of rows) out.push({ token: r.token, kind: 'p', gameName: r.game_name, personName: r.name });
  }
  return out;
}

// ---------- Superadmin ----------

export interface GameSummary {
  id: string;
  name: string;
  adminToken: string;
  adminName: string | null;
  participants: number;
  drawnAt: Date | null;
  eventDate: string | null;
  createdAt: Date;
}

export async function listGames(q: string): Promise<GameSummary[]> {
  const { rows } = await pool.query(
    `SELECT g.id, g.name, g.admin_token, g.drawn_at, g.event_date, g.created_at,
            (SELECT name FROM participants WHERE game_id = g.id AND is_admin LIMIT 1) AS admin_name,
            (SELECT count(*)::int FROM participants WHERE game_id = g.id) AS participants
     FROM games g
     WHERE $1 = '' OR g.name ILIKE '%' || $1 || '%'
        OR EXISTS (SELECT 1 FROM participants p WHERE p.game_id = g.id AND p.name ILIKE '%' || $1 || '%')
     ORDER BY g.created_at DESC
     LIMIT 300`,
    [q.trim().slice(0, 100)],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    adminToken: r.admin_token,
    adminName: r.admin_name,
    participants: r.participants,
    drawnAt: r.drawn_at,
    eventDate: r.event_date,
    createdAt: r.created_at,
  }));
}

export async function superDeleteGame(gameId: string) {
  if (!isUuid(gameId)) return;
  await pool.query('DELETE FROM games WHERE id = $1', [gameId]);
}

export async function superRegenerateAdminToken(gameId: string) {
  if (!isUuid(gameId)) return;
  await pool.query('UPDATE games SET admin_token = $2, updated_at = now() WHERE id = $1', [gameId, newToken()]);
}
