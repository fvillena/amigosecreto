'use client';

import { useEffect, useState } from 'react';
import { checkLinksAction } from './actions';

// Links abiertos en este navegador, para volver a encontrarlos desde la página de inicio.
// Solo se guardan en este dispositivo (localStorage); el servidor no sabe quién los abrió.

const KEY = 'amigo-secreto:links';
const MAX = 50;

export interface StoredLink {
  kind: 'admin' | 'p';
  id: string; // id del juego (admin) o del participante: un link regenerado reemplaza al anterior
  token: string;
  gameName: string;
  personName: string | null;
  lastVisit: number;
}

function load(): StoredLink[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((l) => l && (l.kind === 'admin' || l.kind === 'p') && l.token) : [];
  } catch {
    return [];
  }
}

function save(list: StoredLink[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // almacenamiento lleno o bloqueado (ej. modo incógnito estricto): no es crítico
  }
}

/** Guarda (o actualiza) este link en "Tus juegos". */
export function RememberLink(props: Omit<StoredLink, 'lastVisit'>) {
  const { kind, id, token, gameName, personName } = props;
  useEffect(() => {
    const rest = load().filter((l) => !(l.kind === kind && l.id === id));
    save([{ kind, id, token, gameName, personName, lastVisit: Date.now() }, ...rest]);
  }, [kind, id, token, gameName, personName]);
  return null;
}

/** Lista de juegos guardados en este navegador (página de inicio). */
export function MyGames() {
  const [links, setLinks] = useState<StoredLink[] | null>(null);

  useEffect(() => {
    const stored = load();
    setLinks(stored);
    if (stored.length === 0) return;
    // Quita links regenerados o de juegos eliminados, y actualiza nombres.
    checkLinksAction(stored.map(({ kind, token }) => ({ kind, token })))
      .then((valid) => {
        const byToken = new Map(valid.map((v) => [`${v.kind}:${v.token}`, v]));
        const next = stored
          .filter((l) => byToken.has(`${l.kind}:${l.token}`))
          .map((l) => {
            const v = byToken.get(`${l.kind}:${l.token}`)!;
            return { ...l, gameName: v.gameName, personName: v.personName };
          });
        save(next);
        setLinks(next);
      })
      .catch(() => {});
  }, []);

  if (!links || links.length === 0) return null;

  const remove = (l: StoredLink) => {
    const next = load().filter((x) => !(x.kind === l.kind && x.id === l.id));
    save(next);
    setLinks(next);
  };

  const sorted = [...links].sort((a, b) => b.lastVisit - a.lastVisit);

  return (
    <section className="card" aria-labelledby="mis-juegos-titulo">
      <h2 id="mis-juegos-titulo">Tus juegos en este dispositivo</h2>
      <p className="muted small">
        Se guardan solo en este navegador al abrir un panel o un link de participante.
      </p>
      <ul className="my-games">
        {sorted.map((l) => (
          <li key={`${l.kind}:${l.id}`}>
            <a href={l.kind === 'admin' ? `/admin/${l.token}` : `/p/${l.token}`}>
              <span className="my-game-name">{l.gameName}</span>
              <span className="muted small">
                {l.kind === 'admin' ? '⚙️ Panel de administración' : `🎁 Link de participante${l.personName ? ` · ${l.personName}` : ''}`}
              </span>
            </a>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Quitar ${l.gameName} de esta lista`}
              title="Quitar de esta lista (no borra el juego)"
              onClick={() => remove(l)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
