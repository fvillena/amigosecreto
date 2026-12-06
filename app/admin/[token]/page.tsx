import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMeta } from '@/lib/meta';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { getAdminView, type Participant } from '@/lib/game';
import { getBaseUrl } from '@/lib/url';
import { formatDateTime } from '@/lib/format';
import {
  ActionForm,
  AssignmentsProvider,
  CopyButton,
  RestrictionFields,
  RevealToggle,
  Secret,
  Submit,
} from '@/app/components';
import {
  addParticipantsAction,
  addRestrictionAction,
  adjustDrawAction,
  clearDrawAction,
  deleteGameAction,
  regenerateAllTokensAction,
  drawAction,
  regenerateTokenAction,
  removeParticipantAction,
  removeRestrictionAction,
  renameParticipantAction,
  setAssignmentsAction,
  updateGameAction,
} from '@/app/actions';

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const view = await getAdminView((await params).token);
  if (!view) return pageMeta('Amigo Secreto', 'Este link no existe o fue regenerado.');
  return pageMeta(
    `⚙️ Admin · ${view.game.name}`,
    'Link de administrador del amigo secreto. No lo compartas: permite ver y editar todo.',
  );
}

export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await connection();
  const { token } = await params;
  const sp = await searchParams;
  const view = await getAdminView(token);
  if (!view) notFound();
  const { game, participants, restrictions, problems, rulesError } = view;
  const base = await getBaseUrl();
  const adminUrl = `${base}/admin/${token}`;
  const linkOf = (p: Participant) => `${base}/p/${p.token}`;
  const nameOf = (id: string | null) => participants.find((p) => p.id === id)?.name ?? '—';
  const me = participants.find((p) => p.isAdmin);
  const hidden = { adminToken: token };
  const drawn = Boolean(game.drawnAt);
  const opened = participants.filter((p) => p.firstSeenAt).length;
  const withWishes = participants.filter((p) => p.items.length || p.notes).length;

  const whatsapp = (p: Participant) =>
    `https://wa.me/?text=${encodeURIComponent(
      `¡Hola ${p.name}! 🎁 Este es tu link secreto para el amigo secreto "${game.name}". No se lo muestres a nadie:\n${linkOf(p)}`,
    )}`;

  return (
    <AssignmentsProvider storageKey={game.id}>
      <div className="header">
        <div className="eyebrow">Panel de administración</div>
        <h1>{game.name}</h1>
      </div>

      {sp.links && (
        <div className="notice ok">
          <strong>Se regeneraron todos los links.</strong> Los anteriores ya no funcionan. Guarda tu nuevo link de
          administrador (abajo) y reenvíale su link nuevo a cada participante con el botón WhatsApp.
        </div>
      )}

      {sp.nuevo && (
        <div className="notice ok">
          <strong>¡Juego creado!</strong> Ahora agrega a los participantes, define las reglas y haz el sorteo.
        </div>
      )}

      <div className="notice">
        <strong>Guarda este link de administrador.</strong> No hay cuentas ni email: es la única forma de volver a este
        panel. Quien lo tenga puede ver y editar todo.
        <div className="linkbox" style={{ marginTop: 8 }}>
          {adminUrl}
        </div>
        <CopyButton text={adminUrl} label="Copiar link de admin" />
      </div>

      {me && (
        <div className="card">
          <h2>Tu link de participante</h2>
          <p className="muted small">Lo que ven los demás: tu amigo secreto y tus sugerencias.</p>
          <div className="actions">
            <a className="btn small primary" href={`/p/${me.token}`}>
              Abrir mi página
            </a>
            <CopyButton text={linkOf(me)} />
          </div>
        </div>
      )}

      {/* ---------- Participantes ---------- */}
      <div className="card">
        <div className="spread">
          <h2>Participantes ({participants.length})</h2>
          <span className="muted small">
            {opened}/{participants.length} abrieron su link · {withWishes} con sugerencias
          </span>
        </div>
        {drawn && (
          <div style={{ margin: '4px 0 12px' }}>
            <RevealToggle />
          </div>
        )}

        <ul className="people">
          {participants.map((p) => (
            <li key={p.id} className="person">
              <div className="person-name">
                {p.name} {p.isAdmin && <span className="chip admin">Admin</span>}
              </div>
              <div className="chips">
                {p.firstSeenAt ? (
                  <span className="chip ok" title={`Última visita: ${formatDateTime(p.lastSeenAt)}`}>
                    ✓ Abrió su link
                  </span>
                ) : (
                  <span className="chip warn">No ha abierto su link</span>
                )}
                {p.items.length || p.notes ? (
                  <span className="chip ok">
                    ✓ {p.items.length} sugerencia{p.items.length === 1 ? '' : 's'}
                    {p.notes ? ' + notas' : ''}
                  </span>
                ) : (
                  <span className="chip">Sin sugerencias</span>
                )}
                {drawn && (
                  <span className="chip">
                    🎁 → <Secret>{nameOf(p.receiverId)}</Secret>
                  </span>
                )}
              </div>
              <div className="actions">
                <CopyButton text={linkOf(p)} />
                <a className="btn small whatsapp" href={whatsapp(p)} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
                <Link className="btn small" href={`/admin/${token}/p/${p.id}`}>
                  Sugerencias
                </Link>
              </div>
              <details style={{ marginTop: 8 }}>
                <summary>Más opciones</summary>
                <div className="stack">
                  <ActionForm
                    key={p.name}
                    action={renameParticipantAction}
                    hidden={{ ...hidden, participantId: p.id }}
                    className="row"
                  >
                    <input name="name" defaultValue={p.name} maxLength={80} required aria-label="Nombre" />
                    <Submit className="btn small">Renombrar</Submit>
                  </ActionForm>
                  <div className="actions">
                    <ActionForm
                      action={regenerateTokenAction}
                      hidden={{ ...hidden, participantId: p.id }}
                      confirm={`¿Generar un link nuevo para ${p.name}? El link actual dejará de funcionar.`}
                    >
                      <Submit className="btn small">Regenerar link</Submit>
                    </ActionForm>
                    {!p.isAdmin && (
                      <ActionForm
                        action={removeParticipantAction}
                        hidden={{ ...hidden, participantId: p.id }}
                        confirm={
                          drawn
                            ? `¿Eliminar a ${p.name}? El sorteo se ajustará cambiando lo mínimo posible.`
                            : `¿Eliminar a ${p.name}?`
                        }
                      >
                        <Submit className="btn small danger">Eliminar</Submit>
                      </ActionForm>
                    )}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>

        <ActionForm action={addParticipantsAction} hidden={hidden} className="stack" resetOnSuccess>
          <label className="field" style={{ marginTop: 16 }}>
            <span>Agregar participantes (un nombre por línea)</span>
            <textarea name="names" rows={3} placeholder={'Ana\nBeto\nCata'} required />
          </label>
          {drawn && (
            <p className="muted small">
              Ya se hizo el sorteo: al agregar personas se ajustará cambiando lo mínimo posible.
            </p>
          )}
          <Submit className="btn">Agregar</Submit>
        </ActionForm>
      </div>

      {/* ---------- Restricciones ---------- */}
      <div className="card">
        <h2>Reglas especiales</h2>
        <p className="muted small">
          Solo tú las ves. Ejemplos: una pareja que no se puede sacar entre sí, o forzar a quién le sale a alguien.
        </p>
        {rulesError && <div className="notice error">{rulesError}</div>}
        {restrictions.length > 0 && (
          <ul className="restrictions">
            {restrictions.map((r) => (
              <li key={r.id}>
                <span>
                  {r.kind === 'must' ? (
                    <>
                      A <strong>{nameOf(r.giverId)}</strong> le sale <strong>{nameOf(r.receiverId)}</strong> sí o sí
                    </>
                  ) : (
                    <>
                      A <strong>{nameOf(r.giverId)}</strong> no le puede salir <strong>{nameOf(r.receiverId)}</strong>
                      {r.bothWays && <span className="muted"> (ni al revés)</span>}
                    </>
                  )}
                </span>
                <ActionForm action={removeRestrictionAction} hidden={{ ...hidden, restrictionId: r.id }}>
                  <button type="submit" className="icon-btn" aria-label="Eliminar regla">
                    ✕
                  </button>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        {participants.length >= 2 ? (
          <ActionForm action={addRestrictionAction} hidden={hidden}>
            <RestrictionFields people={participants.map(({ id, name }) => ({ id, name }))} />
          </ActionForm>
        ) : (
          <p className="muted small">Agrega participantes para definir reglas.</p>
        )}
      </div>

      {/* ---------- Sorteo ---------- */}
      <div className="card">
        <h2>Sorteo</h2>
        {!drawn ? (
          <>
            <p className="muted">
              Nadie se saca a sí mismo y no hay parejas que se regalen mutuamente (salvo que lo fuerces). Los
              participantes verán su resultado al abrir su link.
            </p>
            <ActionForm action={drawAction} hidden={hidden}>
              <Submit className="btn primary big">🎲 Sortear</Submit>
            </ActionForm>
          </>
        ) : (
          <>
            <p className="muted small">Sorteado el {formatDateTime(game.drawnAt)}.</p>
            {problems.length > 0 && (
              <div className="notice error">
                El sorteo actual no cumple todas las reglas
                <Secret
                  fallback={
                    <p className="small" style={{ margin: '4px 0 8px' }}>
                      ({problems.length} problema{problems.length === 1 ? '' : 's'}. Muestra las asignaciones para ver
                      el detalle.)
                    </p>
                  }
                >
                  :
                  <ul>
                    {problems.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </Secret>
                <ActionForm action={adjustDrawAction} hidden={hidden}>
                  <Submit className="btn small primary">Ajustar sorteo (cambios mínimos)</Submit>
                </ActionForm>
              </div>
            )}

            <Secret
              fallback={
                <div className="hidden-box">
                  <p className="muted">
                    🤫 Las asignaciones están ocultas para que no te lleves la sorpresa. Puedes verlas y editarlas cuando
                    quieras.
                  </p>
                  <RevealToggle className="btn primary" />
                </div>
              }
            >
              <div style={{ marginBottom: 8 }}>
                <RevealToggle />
              </div>
            <ActionForm
              key={participants.map((p) => `${p.id}:${p.receiverId}`).join('|')}
              action={setAssignmentsAction}
              hidden={hidden}
              className="stack"
            >
              <table className="assign-table">
                <tbody>
                  {participants.map((p) => (
                    <tr key={p.id}>
                      <td className="giver">{p.name}</td>
                      <td className="arrow">→</td>
                      <td>
                        <select name={`to_${p.id}`} defaultValue={p.receiverId ?? ''} aria-label={`A quién le regala ${p.name}`}>
                          <option value="" disabled>
                            —
                          </option>
                          {participants
                            .filter((o) => o.id !== p.id)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="actions">
                <Submit className="btn">Guardar cambios manuales</Submit>
              </div>
            </ActionForm>
            </Secret>

            <div className="actions" style={{ marginTop: 16 }}>
              <ActionForm
                action={drawAction}
                hidden={hidden}
                confirm="¿Volver a sortear todo? Las asignaciones actuales cambiarán."
              >
                <Submit className="btn">🎲 Volver a sortear todo</Submit>
              </ActionForm>
              <ActionForm
                action={clearDrawAction}
                hidden={hidden}
                confirm="¿Deshacer el sorteo? Nadie tendrá amigo secreto hasta que vuelvas a sortear."
              >
                <Submit className="btn danger">Deshacer sorteo</Submit>
              </ActionForm>
            </div>
          </>
        )}
      </div>

      {/* ---------- Datos del evento ---------- */}
      <div className="card">
        <h2>Datos del evento</h2>
        <ActionForm action={updateGameAction} hidden={hidden} className="stack">
          <label className="field">
            <span>Nombre del juego</span>
            <input name="name" defaultValue={game.name} required maxLength={120} />
          </label>
          <div className="grid2">
            <label className="field">
              <span>Fecha</span>
              <input type="date" name="eventDate" defaultValue={game.eventDate ?? ''} />
            </label>
            <label className="field">
              <span>Hora</span>
              <input type="time" name="eventTime" defaultValue={game.eventTime ?? ''} />
            </label>
          </div>
          <label className="field">
            <span>Lugar</span>
            <input name="location" defaultValue={game.location} maxLength={200} placeholder="Ej. Casa de la abuela" />
          </label>
          <label className="field">
            <span>Presupuesto</span>
            <input name="budget" defaultValue={game.budget} maxLength={100} placeholder="Ej. Máximo $20.000" />
          </label>
          <label className="field">
            <span>Mensaje para todos</span>
            <textarea
              name="message"
              rows={3}
              defaultValue={game.message}
              maxLength={2000}
              placeholder="Reglas, indicaciones, dress code…"
            />
          </label>
          <Submit className="btn primary">Guardar</Submit>
        </ActionForm>
      </div>

      <div className="card">
        <h2>Zona peligrosa</h2>
        <div className="stack">
          <div>
            <ActionForm
              action={regenerateAllTokensAction}
              hidden={hidden}
              confirm={
                '¿Regenerar TODOS los links? Los links actuales de todos los participantes y tu link de administrador ' +
                'dejarán de funcionar. Tendrás que guardar tu nuevo link de admin y reenviarle el suyo a cada uno. ' +
                'El sorteo, las reglas y las sugerencias no cambian.'
              }
            >
              <Submit className="btn danger">Regenerar todos los links</Submit>
            </ActionForm>
            <p className="muted small" style={{ marginTop: 6 }}>
              Útil si un link se filtró. Cambia los links de todos y tu link de admin; el sorteo no cambia.
            </p>
          </div>
        <ActionForm
          action={deleteGameAction}
          hidden={hidden}
          confirm="¿Eliminar este juego para siempre? Se borrarán participantes, sugerencias y el sorteo."
        >
          <Submit className="btn danger">Eliminar juego</Submit>
        </ActionForm>
        </div>
      </div>
    </AssignmentsProvider>
  );
}
