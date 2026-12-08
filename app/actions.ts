'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as G from '@/lib/game';
import { checkCredentials, endSession, isSuperadmin, startSession } from '@/lib/superadmin';

export interface ActionState {
  ok?: boolean;
  message?: string;
  error?: string;
  at?: number;
}

const str = (fd: FormData, key: string) => String(fd.get(key) ?? '');

async function run(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const message = (await fn()) || undefined;
    revalidatePath('/', 'layout');
    return { ok: true, message, at: Date.now() };
  } catch (e) {
    if (e instanceof G.UserError) return { ok: false, error: e.message, at: Date.now() };
    console.error(e);
    return { ok: false, error: 'Ocurrió un error inesperado. Intenta de nuevo.', at: Date.now() };
  }
}

// ---------- Crear juego ----------

export async function createGameAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let adminToken: string;
  try {
    adminToken = await G.createGame(str(fd, 'name'), str(fd, 'adminName'));
  } catch (e) {
    if (e instanceof G.UserError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: 'No se pudo crear el juego. Intenta de nuevo.' };
  }
  redirect(`/admin/${adminToken}?nuevo=1`);
}

// ---------- Participante ----------

export async function checkLinksAction(links: { kind: string; token: string }[]): Promise<G.StoredLinkStatus[]> {
  if (!Array.isArray(links)) return [];
  return G.checkLinks(links.map((l) => ({ kind: String(l?.kind ?? ''), token: String(l?.token ?? '') })));
}

export async function markSeenAction(token: string): Promise<void> {
  await G.markSeen(String(token));
}

function parseWishes(fd: FormData): { items: G.WishInput[]; notes: string } {
  let items: G.WishInput[] = [];
  try {
    const raw = JSON.parse(str(fd, 'items'));
    if (Array.isArray(raw)) {
      items = raw.map((i) => ({
        text: String(i?.text ?? ''),
        url: String(i?.url ?? ''),
        price: String(i?.price ?? ''),
      }));
    }
  } catch {
    // sin ítems
  }
  return { items, notes: str(fd, 'notes') };
}

export async function saveWishesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { items, notes } = parseWishes(fd);
  const adminToken = str(fd, 'adminToken');
  return run(async () => {
    if (adminToken) await G.saveWishesByAdmin(adminToken, str(fd, 'participantId'), items, notes);
    else await G.saveWishesByToken(str(fd, 'token'), items, notes);
    return 'Sugerencias guardadas.';
  });
}

// ---------- Admin ----------

export async function updateGameAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await G.updateGame(str(fd, 'adminToken'), {
      name: str(fd, 'name'),
      eventDate: str(fd, 'eventDate'),
      eventTime: str(fd, 'eventTime'),
      location: str(fd, 'location'),
      budget: str(fd, 'budget'),
      message: str(fd, 'message'),
    });
    return 'Datos del evento guardados.';
  });
}

export async function addParticipantsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() => G.addParticipants(str(fd, 'adminToken'), str(fd, 'names').split('\n')));
}

export async function renameParticipantAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await G.renameParticipant(str(fd, 'adminToken'), str(fd, 'participantId'), str(fd, 'name'));
    return 'Nombre actualizado.';
  });
}

export async function removeParticipantAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() => G.removeParticipant(str(fd, 'adminToken'), str(fd, 'participantId')));
}

export async function regenerateTokenAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() => G.regenerateParticipantToken(str(fd, 'adminToken'), str(fd, 'participantId')));
}

export async function addRestrictionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() =>
    G.addRestriction(
      str(fd, 'adminToken'),
      str(fd, 'giverId'),
      str(fd, 'receiverId'),
      str(fd, 'kind'),
      fd.get('bothWays') === 'on',
    ),
  );
}

export async function removeRestrictionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await G.removeRestriction(str(fd, 'adminToken'), str(fd, 'restrictionId'));
    return 'Restricción eliminada.';
  });
}

export async function drawAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() => G.runDraw(str(fd, 'adminToken')));
}

export async function adjustDrawAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(() => G.adjustDraw(str(fd, 'adminToken')));
}

export async function clearDrawAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await G.clearDraw(str(fd, 'adminToken'));
    return 'Se deshizo el sorteo.';
  });
}

export async function setAssignmentsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const pairs: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith('to_')) pairs[key.slice(3)] = String(value);
  }
  return run(() => G.setAssignments(str(fd, 'adminToken'), pairs));
}

export async function regenerateAllTokensAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let newAdmin: string;
  try {
    newAdmin = await G.regenerateAllTokens(str(fd, 'adminToken'));
  } catch (e) {
    if (e instanceof G.UserError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: 'No se pudieron regenerar los links. Intenta de nuevo.' };
  }
  revalidatePath('/', 'layout');
  redirect(`/admin/${newAdmin}?links=1`);
}

export async function deleteGameAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await run(() => G.deleteGame(str(fd, 'adminToken')));
  if (!res.ok) return res;
  redirect('/?eliminado=1');
}

// ---------- Superadmin ----------

export async function superLoginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!checkCredentials(str(fd, 'user'), str(fd, 'password'))) {
    await new Promise((r) => setTimeout(r, 1000));
    return { ok: false, error: 'Usuario o contraseña incorrectos.' };
  }
  await startSession();
  redirect('/superadmin');
}

export async function superLogoutAction() {
  await endSession();
  redirect('/superadmin');
}

async function requireSuper() {
  if (!(await isSuperadmin())) throw new G.UserError('Sesión de superadmin expirada.');
}

export async function superDeleteGameAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await requireSuper();
    await G.superDeleteGame(str(fd, 'gameId'));
    return 'Juego eliminado.';
  });
}

export async function superRegenerateAdminAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await requireSuper();
    await G.superRegenerateAdminToken(str(fd, 'gameId'));
    return 'Nuevo link de admin generado. El anterior ya no funciona.';
  });
}
