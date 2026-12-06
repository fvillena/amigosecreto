import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { getParticipantView } from '@/lib/game';
import { EventInfo, ReceiverCard } from '@/app/shared';
import { Reveal, VisitTracker, WishEditor } from '@/app/components';

export default async function ParticipantPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const view = await getParticipantView(token);
  if (!view) notFound();
  const { game, me, receiver } = view;

  return (
    <>
      <VisitTracker token={token} />
      <div className="header">
        <div className="eyebrow">Amigo secreto</div>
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
    </>
  );
}
