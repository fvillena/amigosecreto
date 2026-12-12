# Despliegue automático con un runner propio

Cada push a `main` ejecuta [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) en un **runner de GitHub
Actions instalado en la VM**. El runner se conecta hacia GitHub (no hay que abrir puertos ni exponer SSH) y en la VM:

1. Actualiza el código (`git merge --ff-only`; `.env` y `docker-compose.yml` no se tocan).
2. Construye la imagen. Si la compilación o los tests fallan, **la versión anterior sigue funcionando**.
3. Levanta la nueva versión (las migraciones se aplican solas al arrancar).
4. Verifica que la app responda; si no, muestra los logs y marca el despliegue como fallido.

Cada despliegue queda registrado en la pestaña **Actions** del repositorio, y se puede lanzar a mano con
**Actions → Desplegar → Run workflow**.

---

## 0. Seguridad: el repositorio es público

Un runner propio ejecuta en tu VM lo que diga el workflow. En un repositorio público, cualquiera puede abrir un pull
request que agregue su propio workflow y lo haga correr en tu runner. Elige **una** de estas protecciones antes de
instalarlo:

- **Opción A (recomendada): hacer el repositorio privado.**
  GitHub → repositorio → *Settings → General* → al final, *Danger Zone → Change visibility → Make private*.
- **Opción B: exigir aprobación para pull requests externos.**
  GitHub → repositorio → *Settings → Actions → General* → en la sección de workflows de pull requests de forks,
  elige **requerir aprobación para todos los colaboradores externos** (*Require approval for all external
  contributors* / *all outside collaborators*). Nunca apruebes un workflow de alguien que no conoces.

## 1. Crear un usuario para el runner

El runner no debe correr como `root`. Se crea un usuario propio con permiso para usar Docker:

```bash
sudo useradd --create-home --shell /bin/bash github-runner
sudo usermod -aG docker github-runner
```

> Estar en el grupo `docker` equivale en la práctica a tener acceso de administrador a la VM. Por eso es importante
> el paso 0.

## 2. Mover el despliegue a `/opt/amigosecreto`

El usuario del runner no puede entrar a `/root`, así que el despliegue se mueve a `/opt`. La app queda detenida
unos segundos; los datos (`pgdata`) se mueven con la carpeta y no se pierden.

```bash
cd /root/amigosecreto
docker compose down

sudo mv /root/amigosecreto /opt/amigosecreto
cd /opt/amigosecreto

# Todo pasa a ser del usuario del runner, excepto pgdata (que es del usuario interno de Postgres)
sudo find . -path ./pgdata -prune -o -exec chown github-runner:github-runner {} +
sudo chmod 600 .env

# Levantar de nuevo, ahora como el usuario del runner
sudo -u github-runner docker compose up -d
sudo -u github-runner docker compose logs --tail=20 app
```

Comprueba que el usuario del runner puede actualizar el código:

```bash
sudo -u github-runner git -C /opt/amigosecreto fetch origin main && echo OK
```

> Si prefieres otra carpeta, define la variable `DEPLOY_DIR` en GitHub → *Settings → Secrets and variables →
> Actions → Variables*.

## 3. Instalar el runner

1. En GitHub → repositorio → *Settings → Actions → Runners → **New self-hosted runner*** → *Linux*, *x64*.
2. GitHub muestra los comandos de descarga y un **token temporal**. En la VM, como el usuario del runner:

   ```bash
   sudo -iu github-runner
   mkdir actions-runner && cd actions-runner

   # Pega aquí los comandos de la sección "Download" que muestra GitHub (curl … y tar xzf …)

   ./config.sh --url https://github.com/fvillena/amigosecreto \
     --token EL_TOKEN_QUE_MUESTRA_GITHUB \
     --name vm-produccion \
     --labels amigosecreto \
     --unattended
   exit
   ```

   La etiqueta `amigosecreto` es importante: el workflow solo corre en runners con esa etiqueta.

3. Instalarlo como servicio, para que arranque solo con la VM:

   ```bash
   cd /home/github-runner/actions-runner
   sudo ./svc.sh install github-runner
   sudo ./svc.sh start
   sudo ./svc.sh status
   ```

4. En GitHub → *Settings → Actions → Runners* debería aparecer `vm-produccion` como **Idle**.

## 4. Probar

GitHub → *Actions* → **Desplegar** → **Run workflow**. Debería terminar en verde con "La app responde."

---

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| `permission denied … /var/run/docker.sock` | El usuario no está en el grupo `docker`, o el servicio se instaló antes de agregarlo: `sudo usermod -aG docker github-runner` y luego `sudo ./svc.sh stop && sudo ./svc.sh start`. |
| `fatal: detected dubious ownership` | Algún archivo quedó con otro dueño: repite el `find … chown` del paso 2. |
| `Not possible to fast-forward` | Hay cambios locales en archivos versionados en la VM. Revisa con `git -C /opt/amigosecreto status`; descártalos (`git checkout -- <archivo>`) o súbelos al repositorio. |
| El despliegue queda en *Queued* | El runner está apagado o sin la etiqueta `amigosecreto`: `sudo ./svc.sh status` en `/home/github-runner`. |
| "La app no respondió" | Revisa los logs que muestra el paso, o `docker compose logs app` en la VM. |
| El disco se llena | Cada despliegue ya borra imágenes viejas y el caché de construcción. Para ver qué ocupa espacio: `docker system df`. Para liberar a mano: `docker image prune -f` y `docker builder prune -af`. |

## Avisar a los buscadores (IndexNow)

Después de cada despliegue exitoso, el paso "Avisar a los buscadores" envía la página de inicio a IndexNow, que
comparte el aviso con Bing, Yandex, Seznam, Naver y otros. Si falla, el despliegue no falla: solo deja una advertencia
en el resumen de la ejecución. Si el sitio usa otro dominio, define la variable del repositorio `SITE_URL` (Settings →
Secrets and variables → Actions → Variables), por ejemplo `https://amigosecreto.cl`.

## Desinstalar

```bash
cd /home/github-runner/actions-runner
sudo ./svc.sh stop && sudo ./svc.sh uninstall
sudo -u github-runner ./config.sh remove --token TOKEN_DE_ELIMINACION   # GitHub lo muestra al quitar el runner
```
