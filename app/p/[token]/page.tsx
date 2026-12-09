import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMeta } from '@/lib/meta';
import { connection } from 'next/server';
import { getParticipantView } from '@/lib/game';
import { EventInfo, ReceiverCard } from '@/app/shared';
import { Reveal, VisitTracker, WishEditor } from '@/app/components';
import { RememberLink } from '@/app/my-games';

type Props = { params: Promise<{ token: string }> };

// Vista previa del link: nombra el juego y a la persona, nunca a quién le tocó.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getParticipantView((await params).token);
  if (!view) return pageMeta('Amigo Secreto', 'Este link no existe o fue regenerado.');
  return pageMeta(
    `🎁 ${view.game.name}`,
    `${view.me.name}, este es tu link secreto: entra para ver a quién te tocó regalarle y dejar tus sugerencias.`,
  );
}

export default async function ParticipantPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const view = await getParticipantView(token);
  if (!view) notFound();
  const { game, me, receiver } = view;

  return (
    <>
      <VisitTracker token={token} />
      <RememberLink kind="p" id={me.id} token={token} gameName={game.name} personName={me.name} />
      <div className="header">
        <div className="eyebrow">Tu juego</div>
        <h1>{game.name}</h1>
        <p className="muted">Hola, {me.name} 👋</p>
      </div>

      <EventInfo game={game} />

      <div className="card">
        <h2>Tu amigo secreto</h2>
        {receiver ? (
          <Reveal label="🎁 Ver a quién me tocó">
            <ReceiverCard receiver={receiver} />
          </Reveal>
        ) : (
          <p className="muted">
            El sorteo aún no se ha realizado. Vuelve a este mismo link más tarde. Mientras tanto, deja tus sugerencias
            de regalo 👇
          </p>
        )}
      </div>

      <div className="card">
        <h2>Mis sugerencias de regalo</h2>
        <p className="muted small">Opcional. Las verá quien te saque. Puedes cambiarlas cuando quieras.</p>
        <WishEditor items={me.items} notes={me.notes} hidden={{ token }} />
      </div>

      <p className="muted small center">
        Este link es solo tuyo: no lo compartas. Guárdalo para volver a entrar.
      </p>

      <p className="muted small center promo">
        ¿Organizas otro grupo? <Link href="/">Crea tu amigo secreto gratis</Link>
      </p>
    </>
  );
}
