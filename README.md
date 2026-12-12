# 🎁 Amigo Secreto

Plataforma para organizar un amigo secreto **sin login ni email**. Cada participante recibe un link secreto; el
administrador del juego (que también participa) controla todo desde su propio link.

## Funcionalidades

- **Sin cuentas.** Links con tokens aleatorios de 144 bits (`/p/<token>` para participantes, `/admin/<token>` para el admin).
- **Admin del juego** (también participa): edita todo, ve todas las asignaciones, copia o comparte los links por
  WhatsApp, regenera links (el anterior deja de funcionar), edita las sugerencias de cualquiera y ve el estado de
  cada persona (si abrió su link y si dejó sugerencias).
- **Reglas especiales** (solo las ve el admin):
  - *Sí o sí*: A le regala a B.
  - *No le puede salir*: A no puede regalarle a B, con opción "en ambos sentidos".
  - Se validan al crearlas, y antes de sortear se avisa si son contradictorias o imposibles.
- **Sorteo**: nadie se saca a sí mismo y no hay pares recíprocos (A→B y B→A), salvo que se fuercen ambos sentidos con
  "sí o sí". Si las reglas lo permiten, el sorteo es uniforme entre todas las asignaciones válidas.
- **Ajuste mínimo**: si se agrega o elimina a alguien después del sorteo, se cambia la menor cantidad posible de
  asignaciones y se avisa a quiénes les cambió. También hay "Ajustar sorteo" para cuando se agregan reglas después de sortear.
- **Asignaciones ocultas para el admin**: parten censuradas (██████) para que el admin, que también juega, no se lleve
  la sorpresa. Con "👀 Mostrar asignaciones" se ven y se pueden editar. La elección se recuerda solo en esa pestaña.
- **Edición manual** de las asignaciones, con aviso si no cumplen las reglas.
- **Sugerencias de regalo**: lista de ítems (texto y link opcional) más notas libres. El monto lo define el presupuesto del juego. Se pueden editar siempre.
- **Datos del evento**: fecha, hora, lugar, presupuesto y un mensaje para todos.
- **Superadmin** (`/superadmin`, usuario y contraseña): busca juegos, abre cualquier panel, regenera el link de admin
  (por ejemplo, si el admin lo perdió) y elimina juegos.

- **Vista previa en WhatsApp**: imagen, ícono y descripción propios. El link de participante muestra el nombre del
  juego y de la persona, nunca a quién le tocó. La imagen está en `public/og.jpg`.

- **SEO**: solo la página de inicio se indexa, con contenido, preguntas frecuentes, datos estructurados (JSON-LD),
  `robots.txt`, `sitemap.xml`, URL canónica y manifiesto. Los links de juegos, el panel de admin y el superadmin
  llevan `noindex`. Define `APP_URL` para que la URL canónica y el sitemap usen tu dominio.
- **IndexNow**: cada despliegue avisa a Bing, Yandex, Seznam y otros buscadores que el sitio cambió. La clave está en
  `public/<clave>.txt` y en `.github/workflows/deploy.yml` (`INDEXNOW_KEY`); si usas otro dominio, define la variable
  del repositorio `SITE_URL`. Google no usa IndexNow: para Google, registra el sitio en Search Console.

### Detalles de privacidad

- La visita de un participante se registra con JavaScript al abrir la página, así que las vistas previas de WhatsApp
  no cuentan como "abrió su link".
- El resultado se muestra al tocar "Ver a quién me tocó", para que nadie lo vea por accidente.
- `Referrer-Policy: no-referrer`: el link secreto no se filtra al hacer clic en los links de las sugerencias.
- `noindex` en los links de juegos, el panel de admin y el superadmin.

## Despliegue con Docker

```bash
cp .env.example .env                              # completa los valores
cp docker-compose.example.yml docker-compose.yml  # ajústalo a tu VM si hace falta
docker compose up -d --build
```

`docker-compose.yml` y `.env` no se versionan (están en `.gitignore`), así que puedes adaptarlos a tu servidor
(puertos, redes, proxy, etc.) sin conflictos al hacer `git pull`.

La app queda en el puerto `APP_PORT` (por defecto 3000). Al arrancar, aplica sola las migraciones pendientes.

> **Redes:** si conectas `app` a una red externa (por ejemplo, la de tu reverse proxy), deja también la red
> `default`. Si no, `app` no puede llegar a `db` y el arranque queda en "esperando la base de datos":
>
> ```yaml
>   app:
>     networks: [default, mi-red-del-proxy]
> ```

### Despliegue automático

Con un runner de GitHub Actions instalado en la VM, cada push a `main` se despliega solo. Las instrucciones están en
[docs/DEPLOY.md](docs/DEPLOY.md).

### Variables de entorno

| Variable | Descripción |
|---|---|
| `POSTGRES_PASSWORD` | Contraseña de Postgres (obligatoria). |
| `APP_URL` | URL pública, ej. `https://amigo.ejemplo.cl`. Se usa para armar los links que se comparten. Si falta, se deduce de los headers. |
| `SUPERADMIN_USER`, `SUPERADMIN_PASSWORD` | Credenciales del superadmin. Si falta alguna, `/superadmin` queda desactivado. |
| `SESSION_SECRET` | Secreto para firmar la sesión del superadmin (`openssl rand -base64 32`). |
| `COOKIE_SECURE` | `true` (por defecto). Usa `false` solo si sirves la app por HTTP sin TLS. |
| `TZ` | Zona horaria para mostrar fechas (por defecto `America/Santiago`). |

### Reverse proxy

Next.js valida que las *server actions* vengan del mismo origen, así que el proxy debe reenviar `Host` y
`X-Forwarded-*`. Ejemplo con nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

### Respaldos

Todos los datos están en el volumen `pgdata`:

```bash
docker compose exec db pg_dump -U amigo amigo > respaldo.sql
```

## Desarrollo

```bash
npm install
export DATABASE_URL=postgres://usuario:clave@localhost:5432/amigo
npm run migrate
npm run dev
npm test          # pruebas del algoritmo de sorteo
npm run typecheck
```

### Estructura

```
app/
  page.tsx                  Inicio + crear juego
  p/[token]/                Página del participante
  admin/[token]/            Panel del admin del juego
  admin/[token]/p/[pid]/    Admin editando las sugerencias de un participante
  superadmin/               Panel del superadmin
  actions.ts                Server actions (todas validan el token o la sesión)
  components.tsx            Componentes cliente
lib/
  draw.ts                   Algoritmo de sorteo y ajuste mínimo (puro, con tests)
  game.ts                   Lógica de dominio y acceso a datos
  superadmin.ts             Sesión firmada del superadmin
migrations/                 SQL, se aplican en orden al arrancar
tests/draw.test.ts
```

Stack: Next.js 16 (App Router, server actions), React 19, PostgreSQL 16 (`pg`, sin ORM).
