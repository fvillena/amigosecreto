import { ActionForm, Submit } from './components';
import { createGameAction } from './actions';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <>
      <div className="hero">
        <div className="emoji">🎁</div>
        <h1>Amigo Secreto</h1>
        <p className="muted">Organiza el sorteo sin registrarte. Cada persona recibe su propio link secreto.</p>
      </div>

      {sp.eliminado && <div className="notice ok">El juego fue eliminado.</div>}

      <div className="card">
        <h2>Crear un juego</h2>
        <ActionForm action={createGameAction} className="stack">
          <label className="field">
            <span>Nombre del juego</span>
            <input name="name" required maxLength={120} placeholder="Ej. Navidad familia 2026" />
          </label>
          <label className="field">
            <span>Tu nombre</span>
            <input name="adminName" required maxLength={80} placeholder="Tú también participas" />
          </label>
          <Submit className="btn primary">Crear juego</Submit>
        </ActionForm>
      </div>

      <div className="features">
        <div className="card">
          <h3>🔗 Sin cuentas</h3>
          <p className="muted small">Cada persona entra con su link secreto. Compártelo por WhatsApp.</p>
        </div>
        <div className="card">
          <h3>📝 Sugerencias</h3>
          <p className="muted small">Cada uno puede dejar ideas de regalo, con links y precios.</p>
        </div>
        <div className="card">
          <h3>🎲 Reglas a tu gusto</h3>
          <p className="muted small">Define quién no le puede salir a quién, o quién le sale sí o sí.</p>
        </div>
      </div>
    </>
  );
}
