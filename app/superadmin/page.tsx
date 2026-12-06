import { connection } from 'next/server';
import { isSuperadmin, superadminEnabled } from '@/lib/superadmin';
import { listGames } from '@/lib/game';
import { getBaseUrl } from '@/lib/url';
import { formatDateTime, formatEventDate } from '@/lib/format';
import { ActionForm, CopyButton, Submit } from '@/app/components';
import {
  superDeleteGameAction,
  superLoginAction,
  superLogoutAction,
  superRegenerateAdminAction,
} from '@/app/actions';

export default async function SuperadminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await connection();
  if (!superadminEnabled()) {
    return (
      <div className="card">
        <h1>Superadmin</h1>
        <p className="muted">
          El superadmin no está configurado. Define SUPERADMIN_USER, SUPERADMIN_PASSWORD y SESSION_SECRET.
        </p>
      </div>
    );
  }

  if (!(await isSuperadmin())) {
    return (
      <div className="card" style={{ maxWidth: 420, margin: '40px auto' }}>
        <h1 style={{ marginBottom: 16 }}>Superadmin</h1>
        <ActionForm action={superLoginAction} className="stack">
          <label className="field">
            <span>Usuario</span>
            <input name="user" autoComplete="username" required />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <Submit className="btn primary">Entrar</Submit>
        </ActionForm>
      </div>
    );
  }

  const q = (await searchParams).q ?? '';
  const games = await listGames(q);
  const base = await getBaseUrl();

  return (
    <>
      <div className="header spread">
        <div>
          <div className="eyebrow">Plataforma</div>
          <h1>Superadmin</h1>
        </div>
        <form action={superLogoutAction}>
          <button className="btn small" type="submit">
            Cerrar sesión
          </button>
        </form>
      </div>

      <div className="card">
        <form className="row" method="get">
          <input name="q" defaultValue={q} placeholder="Buscar por juego o participante" />
          <button className="btn" type="submit">
            Buscar
          </button>
        </form>
      </div>

      <div className="card">
        <h2>Juegos ({games.length})</h2>
        {games.length === 0 && <p className="muted">No hay juegos.</p>}
        <ul className="people">
          {games.map((g) => {
            const adminUrl = `${base}/admin/${g.adminToken}`;
            return (
              <li key={g.id} className="person">
                <div className="person-name">{g.name}</div>
                <div className="chips">
                  <span className="chip">Admin: {g.adminName ?? '—'}</span>
                  <span className="chip">{g.participants} participantes</span>
                  {g.drawnAt ? <span className="chip ok">Sorteado</span> : <span className="chip warn">Sin sortear</span>}
                  {g.eventDate && <span className="chip">{formatEventDate(g.eventDate, null)}</span>}
                  <span className="chip">Creado {formatDateTime(g.createdAt)}</span>
                </div>
                <div className="actions">
                  <a className="btn small primary" href={`/admin/${g.adminToken}`}>
                    Abrir panel
                  </a>
                  <CopyButton text={adminUrl} label="Copiar link de admin" />
                  <ActionForm
                    action={superRegenerateAdminAction}
                    hidden={{ gameId: g.id }}
                    confirm="¿Regenerar el link de admin? El actual dejará de funcionar."
                  >
                    <Submit className="btn small">Regenerar link admin</Submit>
                  </ActionForm>
                  <ActionForm
                    action={superDeleteGameAction}
                    hidden={{ gameId: g.id }}
                    confirm={`¿Eliminar "${g.name}" para siempre?`}
                  >
                    <Submit className="btn small danger">Eliminar</Submit>
                  </ActionForm>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
