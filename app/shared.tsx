import type { Game, Participant } from '@/lib/game';
import { formatEventDate } from '@/lib/format';

export function EventInfo({ game }: { game: Game }) {
  const date = formatEventDate(game.eventDate, game.eventTime);
  if (!date && !game.location && !game.budget && !game.message) return null;
  return (
    <div className="card">
      <div className="event-info">
        {date && (
          <div>
            <span className="label">📅 Fecha</span>
            <span>{date}</span>
          </div>
        )}
        {game.location && (
          <div>
            <span className="label">📍 Lugar</span>
            <span>{game.location}</span>
          </div>
        )}
        {game.budget && (
          <div>
            <span className="label">💰 Presupuesto</span>
            <span>{game.budget}</span>
          </div>
        )}
      </div>
      {game.message && <p className="pre" style={{ marginTop: date || game.location || game.budget ? 12 : 0 }}>{game.message}</p>}
    </div>
  );
}

export function WishList({ person }: { person: Participant }) {
  if (person.items.length === 0 && !person.notes) {
    return <p className="muted">Todavía no ha dejado sugerencias.</p>;
  }
  return (
    <>
      {person.items.length > 0 && (
        <ul className="wishes">
          {person.items.map((i) => (
            <li key={i.id}>
              {i.url ? (
                <a href={i.url} target="_blank" rel="noopener noreferrer nofollow">
                  {i.text}
                </a>
              ) : (
                i.text
              )}
              {i.price && <span className="price"> · {i.price}</span>}
            </li>
          ))}
        </ul>
      )}
      {person.notes && (
        <p className="pre" style={{ textAlign: 'left' }}>
          <strong>Notas: </strong>
          {person.notes}
        </p>
      )}
    </>
  );
}

export function ReceiverCard({ receiver }: { receiver: Participant }) {
  return (
    <div className="target">
      <div className="muted">Te tocó regalarle a</div>
      <div className="name">{receiver.name}</div>
      <h3 style={{ textAlign: 'left', marginTop: 16 }}>Sus sugerencias</h3>
      <WishList person={receiver} />
    </div>
  );
}
