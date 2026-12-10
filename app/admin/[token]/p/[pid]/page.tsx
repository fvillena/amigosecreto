import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { getParticipantViewForAdmin } from '@/lib/game';
import { AssignmentsProvider, RevealToggle, Secret, WishEditor } from '@/app/components';

export default async function AdminParticipantPage({
  params,
}: {
  params: Promise<{ token: string; pid: string }>;
}) {
  await connection();
  const { token, pid } = await params;
  const view = await getParticipantViewForAdmin(token, pid);
  if (!view) notFound();
  const { game, me, receiver } = view;

  return (
    <AssignmentsProvider storageKey={game.id}>
      <p>
        <Link href={`/admin/${token}`}>← Volver al panel</Link>
      </p>
      <div className="header">
        <div className="eyebrow">{game.name} · Vista de admin</div>
        <h1>{me.name}</h1>
        {receiver && (
          <div className="row wrap muted">
            <span>
              Le regala a{' '}
              <Secret giverId={me.id} giverName={me.name}>
                {receiver.name}
              </Secret>
            </span>
            <RevealToggle />
          </div>
        )}
      </div>
      <div className="card">
        <h2>Sugerencias de {me.name}</h2>
        <p className="muted small">Como admin puedes editarlas. Esta vista no cuenta como visita de {me.name}.</p>
        <WishEditor items={me.items} notes={me.notes} hidden={{ adminToken: token, participantId: me.id }} />
      </div>
    </AssignmentsProvider>
  );
}
