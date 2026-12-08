import type { Metadata } from 'next';
import { ActionForm, Submit } from './components';
import { MyGames } from './my-games';
import { createGameAction } from './actions';
import { pageMeta, SITE_NAME } from '@/lib/meta';
import { getBaseUrl } from '@/lib/url';

const TITLE = 'Amigo Secreto Online Gratis: sorteo sin registro por WhatsApp';
const DESCRIPTION =
  'Sorteo de amigo secreto online, gratis y sin registro. Envía links secretos por WhatsApp, agrega sugerencias de regalo y define reglas. Listo en un minuto.';

export const metadata: Metadata = {
  ...pageMeta(TITLE, DESCRIPTION, '/og-home.jpg'),
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  keywords: [
    'amigo secreto',
    'amigo secreto online',
    'sorteo amigo secreto',
    'amigo secreto gratis',
    'amigo invisible',
    'intercambio de regalos',
    'sorteo por WhatsApp',
  ],
};

const STEPS = [
  {
    title: 'Crea el juego',
    text: 'Ponle un nombre y escribe el tuyo. No necesitas cuenta, email ni contraseña.',
  },
  {
    title: 'Agrega a los participantes',
    text: 'Escribe los nombres, uno por línea, y define la fecha, el lugar y el presupuesto del intercambio.',
  },
  {
    title: 'Haz el sorteo',
    text: 'Con un clic se asigna a quién le regala cada uno, respetando las reglas que definas.',
  },
  {
    title: 'Comparte los links por WhatsApp',
    text: 'Cada persona recibe su propio link secreto para ver a quién le tocó y dejar sus sugerencias de regalo.',
  },
];

const FEATURES = [
  {
    icon: '🔗',
    title: 'Sin registro',
    text: 'Nadie tiene que crear una cuenta. Cada participante entra con su link secreto.',
  },
  {
    icon: '💬',
    title: 'Envío por WhatsApp',
    text: 'Manda cada link con un mensaje listo en un toque, o cópialo para enviarlo por donde quieras.',
  },
  {
    icon: '📝',
    title: 'Sugerencias de regalo',
    text: 'Cada persona deja ideas con links a tiendas y notas como tallas o gustos. Las ve solo quien le regala.',
  },
  {
    icon: '🎲',
    title: 'Reglas especiales',
    text: 'Evita que una pareja se saque entre sí, o define a quién le sale alguien sí o sí.',
  },
  {
    icon: '🔄',
    title: 'Cambios sin rehacer el sorteo',
    text: 'Si alguien se suma o se baja después del sorteo, se ajusta cambiando lo mínimo posible.',
  },
  {
    icon: '🤫',
    title: 'El organizador también juega',
    text: 'Los resultados quedan ocultos para el organizador, así también se lleva la sorpresa.',
  },
];

const FAQ = [
  {
    q: '¿Es gratis?',
    a: 'Sí. Puedes crear todos los sorteos de amigo secreto que quieras, sin costo y sin publicidad.',
  },
  {
    q: '¿Necesito registrarme o dar mi email?',
    a: 'No. Al crear el juego recibes un link de administrador; guárdalo, porque es la forma de volver a tu panel. Los participantes tampoco se registran.',
  },
  {
    q: '¿Cómo sabe cada persona quién es su amigo secreto?',
    a: 'Cada participante recibe un link secreto, por ejemplo por WhatsApp. Al abrirlo ve a quién le tocó regalarle y las sugerencias de regalo de esa persona.',
  },
  {
    q: '¿Puedo evitar que a una pareja le toquen entre sí?',
    a: 'Sí. Puedes definir reglas como "a Ana no le puede salir Beto", en uno o en ambos sentidos, o "a Cata le sale Dani sí o sí". El sorteo tampoco arma parejas que se regalen mutuamente.',
  },
  {
    q: '¿Qué pasa si alguien se suma o se baja después del sorteo?',
    a: 'El sorteo se ajusta automáticamente cambiando la menor cantidad posible de asignaciones, y te avisa a quién le cambió para que le pidas revisar su link.',
  },
  {
    q: 'Si organizo el juego, ¿puedo participar sin saber los resultados?',
    a: 'Sí. Las asignaciones aparecen ocultas en el panel del organizador y solo se muestran si tú decides verlas.',
  },
  {
    q: '¿Sirve para amigo invisible o intercambio de regalos?',
    a: 'Sí. Amigo secreto, amigo invisible e intercambio de regalos son el mismo juego: cada persona le regala a otra elegida al azar.',
  },
];

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const base = await getBaseUrl();

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: SITE_NAME,
      url: `${base}/`,
      description: DESCRIPTION,
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Cualquiera (navegador web)',
      inLanguage: 'es',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'CLP' },
      image: `${base}/og-home.jpg`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        // JSON.stringify no escapa "<": se reemplaza para que no pueda cerrar la etiqueta <script>.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <header className="hero">
        <div className="emoji" aria-hidden="true">
          🎁
        </div>
        <h1>Amigo secreto online, gratis y sin registro</h1>
        <p className="lead">
          Haz el sorteo en un minuto y envía a cada persona su link secreto por WhatsApp. Con sugerencias de regalo y
          reglas para que nadie le toque a su pareja.
        </p>
      </header>

      {sp.eliminado && <div className="notice ok">El juego fue eliminado.</div>}

      <MyGames />

      <section className="card" id="crear" aria-labelledby="crear-titulo">
        <h2 id="crear-titulo">Crea tu sorteo de amigo secreto</h2>
        <ActionForm action={createGameAction} className="stack">
          <label className="field">
            <span>Nombre del juego</span>
            <input name="name" required maxLength={120} placeholder="Ej. Navidad familia 2026" />
          </label>
          <label className="field">
            <span>Tu nombre</span>
            <input name="adminName" required maxLength={80} placeholder="Tú también participas" />
          </label>
          <Submit className="btn primary">Crear juego gratis</Submit>
        </ActionForm>
      </section>

      <section className="section" aria-labelledby="como-titulo">
        <h2 id="como-titulo">Cómo hacer un amigo secreto online</h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p className="muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="section" aria-labelledby="features-titulo">
        <h2 id="features-titulo">Todo lo que necesitas para tu intercambio de regalos</h2>
        <div className="features">
          {FEATURES.map((f) => (
            <div key={f.title} className="card">
              <h3>
                <span aria-hidden="true">{f.icon}</span> {f.title}
              </h3>
              <p className="muted small">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="faq-titulo">
        <h2 id="faq-titulo">Preguntas frecuentes sobre el amigo secreto</h2>
        <div className="card faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="section center">
        <a className="btn primary big cta" href="#crear">
          🎁 Crear mi amigo secreto
        </a>
      </section>

      <footer className="footer muted small center">
        {SITE_NAME}: sorteo de amigo secreto e intercambio de regalos online, gratis y sin registro.
      </footer>
    </>
  );
}
