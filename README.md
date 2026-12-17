# J.A.R.V.I.S.

Asistente personal con inteligencia artificial, al estilo de Jarvis.
**Autor:** Maldonado Jorge Matias · JMM Gestiones & Tecnología
**Estado:** Fase 2 (organización: tareas, recordatorios, agenda y Telegram). Ver [`ESTADO.md`](ESTADO.md) y [`SEGURIDAD.md`](SEGURIDAD.md).

---

## Qué cambió respecto de la versión anterior

| Antes (`index.html` único) | Ahora (Fase 0) |
|---|---|
| Clave de Gemini en `localStorage` y en la URL | **Ninguna clave en el dispositivo.** La clave vive en los secrets de Supabase y viaja en un encabezado |
| Cualquiera con la página podía usarla | Login con **código por email + app de autenticación (TOTP)**, un solo usuario permitido |
| Historial en texto plano en el teléfono | Historial en Supabase con **RLS**, sincronizado entre dispositivos |
| GPS exacto enviado a dos servicios externos | Ubicación redondeada a ~1 km, solo a Open-Meteo y desde el servidor (o una "ciudad base") |
| Sin CSP; Tailwind sin versión | **CSP estricta**, librerías con versión fija y **SRI** |
| Nombres reales enviados al modelo | **Seudonimización**: el modelo ve `[PERSONA_3]`, `[TEL_1]`… |
| No instalable | PWA instalable (manifest + service worker) |
| Respuesta completa antes de hablar | **Streaming**: empieza a hablar con la primera frase |

## Arquitectura

```
 Navegador (GitHub Pages)                    Supabase
 ┌──────────────────────┐   JWT (aal2)   ┌──────────────────────────────────────┐
 │ index.html + js/     │ ─────────────▶ │ Edge Function jarvis-chat            │
 │ reactor, voz, chat   │ ◀── SSE ────── │  ├ verifica JWT, email, MFA, dueño   │
 │ (sin claves)         │                │  ├ límites por minuto y por día      │
 └─────────┬────────────┘                │  ├ seudonimiza ──▶ Gemini (clave en  │
           │ RLS (solo dueño + aal2)     │  │                   secrets)         │
           └───────────────────────────▶ │  ├ herramientas (clima: Open-Meteo)  │
                                         │  └ reidentifica y responde           │
                                         │ Postgres + RLS: ajustes, mensajes,   │
                                         │ actividad, seudonimos, contadores    │
                                         └──────────────────────────────────────┘
```

## Estructura

```
web/                         lo que se publica en GitHub Pages
  index.html                 pantallas: carga, login, app, ajustes
  css/jarvis.css             el reactor
  js/config.js               URL y clave PÚBLICA (las completa el workflow)
  js/supa.js · auth.js       cliente de Supabase, login + MFA
  js/api.js                  llamada a jarvis-chat (SSE) y tablas
  js/voz.js                  hablar (por frases) y escuchar (manos libres)
  js/ui.js · app.js          interfaz, tarjetas de confirmación y flujo principal
  js/paneles.js              pantallas Memoria (perfil, recuerdos, nombres) y Actividad
  js/organizacion.js         pantalla Hoy, conexiones (Google, Telegram) y avisos en la app
  js/cerebro.js              pantalla Cerebro: visualización en vivo (canvas, solo lectura)
  js/ondas.js                onda de voz debajo del reactor mientras Jarvis habla
  js/adjuntos.js             fuentes de noticias y ficha de proyecto debajo de la respuesta
  js/lector-cronograma.js    lee el PDF del cronograma en el navegador (pdf.js)
  js/documentos.js           pantalla DOCS: cronograma (vista previa, versiones) y reglamentos/manuales
  js/lector-documentos.js    PDF → texto por página → fragmentos (en el navegador)
  js/nativo.js               puente con la app de Android (huella, voz, WhatsApp)
  js/notificaciones.js       alarmas del celular para recordatorios y reuniones (solo en la app)
  js/planeta.js              planeta holográfico de fondo en el Chat y en el núcleo del Guardián (Fase 9A)
  vendor/pdfjs-6.5.438/      pdf.js alojado (verificado contra el paquete oficial)
  vendor/three-0.187.0/      three.js alojado para el planeta (verificado contra el paquete oficial)
  img/planeta-mapa.png       mapa chico del planeta (lo arma scripts/generar-mapa-planeta.py)
  manifest.webmanifest · sw.js · icons/ · img/
supabase/
  migrations/                esquema, RLS y funciones SQL
  functions/jarvis-chat/     el cerebro (charla, herramientas, memoria automática)
  functions/jarvis-acciones/ recuerdos, perfil, tareas, agenda de hoy, vínculo de Telegram, confirmar/cancelar
  functions/jarvis-cron/     el reloj: avisos con insistencia, resumen matutino, sincronizar calendario
  functions/jarvis-telegram/ webhook del bot (solo atiende al dueño)
  functions/jarvis-google/   conectar Google Calendar (OAuth con PKCE)
  functions/_compartido/     seguridad, agente, seudonimización, LLM, embeddings,
                             memoria, confirmaciones, herramientas, GitHub (solo lectura),
                             noticias por RSS (fuentes-noticias.json) y lectura de ESTADO.md
  functions/_pruebas/        pruebas automáticas (deno test)
  tests/verificar_seguridad.sql
app/                         app de Android (Capacitor 8.6.2): muestra la misma web
  capacitor.config.json      webDir = ../web
  android/…/JarvisNativoPlugin.java   código nativo propio: huella, voz, abrir WhatsApp
pruebas-web/                 pruebas de la web y la app en un navegador real (Playwright, todo simulado)
docs/plantillas/              ESTADO.md y bloque de CLAUDE.md para sus otros repositorios
scripts/                     buscar-secretos, configurar-web, verificar-publicado, revisar-noticias, verificar-librerias,
                             conexion-db y firmar-apk (firma de la app guardada en Supabase Vault),
                             generar-llaves-copia, copia-cifrar y restaurar-copia (copias de seguridad)
.github/workflows/           pages (web), supabase (backend), android (APK), pruebas-web, copia (semanal),
                             secretos, noticias (revisa las fuentes)
```

---

## Puesta en marcha (paso a paso)

> **Regla de oro:** las claves se pegan **solo** en Supabase o en GitHub (en los lugares que se indican). Nunca en el código, en un chat ni en un mensaje.

### Paso 0 · Parche de la clave vieja (hacerlo ya)

1. En [aistudio.google.com](https://aistudio.google.com) → **API keys**, mirá a qué proyecto de Google Cloud pertenece tu clave.
2. En [console.cloud.google.com](https://console.cloud.google.com) → ese proyecto → **APIs y servicios → Credenciales** → abrí la clave:
   - **Restricciones de API:** "Restringir clave" → solo **Generative Language API**.
   - **Restricciones de aplicación:** "Sitios web" → `https://jorgematiasmaldonado-lab.github.io/*`.
3. **Facturación:** si el proyecto no tiene cuenta de facturación, no puede generar costos. Si la tiene: **Facturación → Presupuestos y alertas** → presupuesto de USD 1 con alertas al 50/90/100 %.
4. Hasta terminar la Fase 0, no le cuentes a Jarvis datos de terceros.

### Paso 1 · Repositorio

1. Repositorio **público** `J.A.R.V.I.S` en GitHub (ya creado) (Pages gratis requiere repo público; el código no tiene secretos).
2. En **Settings → Code security**, activá **Secret scanning** y **Push protection** (gratis en repos públicos).
3. En **Settings → Pages → Source**, elegí **GitHub Actions**.

### Paso 2 · Proyecto de Supabase

1. Entrá a [supabase.com](https://supabase.com) → **New project**.
   - Nombre: `jarvis` · Región: **South America (São Paulo)** · Plan: Free.
   - Generá una contraseña de base de datos fuerte y **guardala en tu gestor de contraseñas**.
2. Cuando termine, anotá (no son secretos, pero tampoco hace falta publicarlos):
   - **Project URL**: `https://<ref>.supabase.co` (en *Project Settings → Data API*).
   - **Project ref**: las letras de esa URL.
   - **Publishable key** (`sb_publishable_…`) en *Project Settings → API Keys*. Si tu proyecto muestra solo claves "legacy", usá la **anon** (nunca la `service_role`).

### Paso 3 · Autenticación (un solo usuario, con MFA)

En Supabase → **Authentication**:

1. **Users → Add user → Create new user**: tu email, una contraseña larga al azar (no se va a usar) y tildá **Auto Confirm User**.
2. **Sign In / Providers**:
   - **Email**: habilitado.
   - **Allow new users to sign up**: **desactivado** (nadie más puede crear cuenta).
3. **Emails → Templates → Magic Link**: reemplazá el cuerpo por:
   ```html
   <h2>J.A.R.V.I.S.</h2>
   <p>Su código de acceso es: <strong>{{ .Token }}</strong></p>
   <p>Si no lo pidió usted, ignore este mensaje.</p>
   ```
   (Así llega un **código** en lugar de un enlace: la app no acepta enlaces de login.)
4. **URL Configuration → Site URL**: `https://jorgematiasmaldonado-lab.github.io/J.A.R.V.I.S/`
5. **Multi-Factor**: verificá que **TOTP** esté habilitado (viene activado).

### Paso 4 · Secrets de la Edge Function

1. En Google AI Studio creá una **clave nueva** de Gemini. En Google Cloud restringila **solo a Generative Language API**, sin restricción de sitio web (la usa el servidor, no el navegador).
2. En Supabase → **Edge Functions → Secrets**, agregá:

| Nombre | Valor | |
|---|---|---|
| `GEMINI_API_KEY` | la clave nueva | obligatorio |
| `ALLOWED_EMAIL` | tu email | obligatorio |
| `ALLOWED_ORIGINS` | `https://jorgematiasmaldonado-lab.github.io` (sin `/J.A.R.V.I.S`, sin barra final) | obligatorio |
| `LLM_MODELO` | `gemini-flash-lite-latest` (o el ID exacto que figure en AI Studio) | opcional |
| `LIMITE_LLM_POR_DIA` | un poco menos que el límite diario gratuito que muestra AI Studio para tu modelo (*Rate limits*) | recomendado |
| `LIMITE_POR_MINUTO` / `LIMITE_POR_DIA` | por defecto 10 y 300 mensajes | opcional |

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las pone Supabase sola.

### Paso 5 · GitHub: secrets, variables y despliegue

1. **Settings → Environments → New environment** `produccion`. Recomendado: *Required reviewers* = vos (aprobás cada despliegue) y *Deployment branches* = solo `main`.
2. **Token de Supabase con permisos mínimos:** Supabase → tu avatar → **Access Tokens → Generate new token**, nombre `github-jarvis`. Si te deja elegir permisos, marcá **solo** `edge_functions_read` y `edge_functions_write`, limitado a este proyecto.
3. **Cadena de conexión:** en el panel del proyecto, botón **Connect** (arriba) → **Session pooler** → copiá la cadena `postgresql://postgres.xxxx:[YOUR-PASSWORD]@…pooler.supabase.com:5432/postgres` **dejando el marcador `[YOUR-PASSWORD]` (o `[YOUR-DATABASE-PASSWORD]`) tal cual**.
4. En **Settings → Environments → produccion**:
   - **Environment secrets:** `SUPABASE_ACCESS_TOKEN` (el token), `SUPABASE_DB_PASSWORD` (la contraseña de la base), `SUPABASE_PROJECT_REF` (las 20 letras del proyecto; acepta también la URL).
   - **Environment variables:** `SUPABASE_DB_CONEXION` (la cadena del punto 3).
5. En **Settings → Secrets and variables → Actions → Variables** (del repositorio): `SUPABASE_URL` y `SUPABASE_CLAVE_PUBLICA` (la *publishable*).
6. **Actions → Backend → Run workflow**. Corre las pruebas, aplica la base de datos, publica la función y verifica que nada sea público. Todo tiene que quedar en verde.
7. **Actions → Publicar web → Run workflow**. Al terminar, la app queda en `https://jorgematiasmaldonado-lab.github.io/J.A.R.V.I.S/`.

> El workflow de la web **se niega a publicar** si la clave cargada es secreta.

### Paso 6 · Registrar al dueño

Supabase → **SQL Editor** → nueva consulta:

```sql
insert into public.dueno (user_id)
select id from auth.users where email = 'SU_EMAIL_AQUÍ';
```

Después pegá y ejecutá [`supabase/tests/verificar_seguridad.sql`](supabase/tests/verificar_seguridad.sql): **todas las filas tienen que decir OK**.

### Paso 7 · Primer ingreso

1. Abrí la app (celular o compu) → tu email → **Enviar código**.
2. Pegá el código del email (mirá también en spam).
3. Escaneá el QR con tu app de autenticación (Aegis, 2FAS o Google Authenticator) y escribí el código de 6 dígitos.
4. En el celular: menú de Chrome → **Instalar app** / **Agregar a pantalla principal**.
5. **Ajustes**: cómo te llama, ciudad base, voz.

### Paso 8 · Cerrar la puerta vieja

1. En Google AI Studio **borrá la clave vieja**.
2. Abrí la app nueva en cada dispositivo donde usabas la anterior: borra sola la clave vieja y el historial que estaban guardados.

---

## Memoria (Fase 1)

- **Jarvis recuerda solo:** cuando le contás algo duradero ("Mi jefe es Gómez"), lo guarda y dice *"Tomo nota"*. En cada mensaje busca los recuerdos relacionados **por significado** (no por palabras exactas) y los tiene en cuenta.
- **"¿Qué sabés de X?"** → lista lo que recuerda.
- **"Olvidá X"** → aparece una **tarjeta Confirmar / Cancelar**. Hasta que no tocás Confirmar, no se borra nada. La tarjeta vence a los 15 minutos.
- **Nunca guarda** contraseñas, PIN, tarjetas, documentos, CUIL, CBU ni claves: el servidor lo rechaza aunque el modelo lo intente.
- **Pantalla Memoria:**
  - **Perfil:** un texto sobre vos que Jarvis siempre tiene en cuenta.
  - **Recuerdos:** buscar, agregar, editar y borrar.
  - **Nombres protegidos:** las personas cuyo nombre nunca llega a Gemini (se reemplaza por `[PERSONA_3]`). Agregá también otras formas de nombrarlas ("Pérez", "Juancito").
- **Pantalla Actividad:** todo lo que hizo Jarvis (consultas, herramientas, confirmaciones, accesos denegados), sin el texto de tus mensajes.

**Cómo funciona por dentro:** cada recuerdo se guarda con un *embedding* (768 números que representan su significado) calculado por Gemini (`gemini-embedding-001`) sobre el texto **seudonimizado**, y se busca con pgvector en Supabase.

Secrets opcionales nuevos (Supabase → Edge Functions → Secrets):

| Nombre | Por defecto | Para qué |
|---|---|---|
| `LIMITE_EMB_POR_DIA` | 800 | Tope diario de llamadas de memoria (1 por mensaje + 1 por recuerdo guardado) |
| `MEMORIA_UMBRAL` | 0.6 | Qué tan parecido debe ser un recuerdo para usarlo (más alto = más estricto) |
| `EMBEDDINGS_MODELO` | `gemini-embedding-001` | Modelo de embeddings |

> Si agregás un nombre protegido **después** de tener recuerdos sobre esa persona, la búsqueda de esos recuerdos puede funcionar un poco peor. Editarlos (botón Editar → Guardar) recalcula su significado.

## Organización (Fase 2)

**Qué hace:**
- **Tareas:** *"Anotá renovar el seguro para el viernes"*, *"¿Qué tengo pendiente?"*, *"Ya hice lo del seguro"*. También desde la pantalla **Hoy**.
- **Proyectos:** *"Registrá el proyecto Gestión de personal ETAC, también le digo ETAC"*. Las tareas se pueden asociar a un proyecto.
- **Recordatorios que insisten:** *"Recordame mañana a las 10 llamar al banco"*. Avisa por Telegram (con botón **Entendido**) y en la app abierta. Si no confirmás, repite cada 5 minutos, hasta 2 horas. En el horario de *no molestar* espera, salvo las reuniones.
- **Agenda (Google Calendar):** *"¿Qué tengo mañana?"*, *"Agendá reunión con el jefe el jueves a las 9 en el cuartel"*. Si falta la hora o el lugar, pregunta.
- **Reuniones a prueba de olvidos:** cada evento con hora del calendario recibe aviso **la noche anterior (21:00), 1 hora antes y 15 minutos antes**, con insistencia hasta que empiece.
- **Resumen matutino** a la hora elegida, por Telegram y en la pantalla **Hoy** (con botón *Escuchar*).
- **Bot de Telegram:** el mismo Jarvis y la misma memoria. Solo te responde a vos; a cualquier otro lo ignora y lo registra. Las acciones sensibles se confirman con botones. Los audios no se procesan todavía (por privacidad): usá el micrófono del teclado.

### Configurar Telegram (10 minutos)

1. En Telegram, abrí **@BotFather** → `/newbot` → nombre `Jarvis` → usuario que termine en `bot` (ej.: `jmm_jarvis_bot`). Copiá el **token** que te da (no lo pegues en ningún chat).
2. En @BotFather: `/setjoingroups` → elegí tu bot → **Disable** (nadie puede meterlo en grupos).
3. **Supabase → Edge Functions → Secrets:** agregá `TELEGRAM_BOT_TOKEN` con el token.
4. **Seguridad:** en Telegram, *Ajustes → Privacidad y seguridad → Verificación en dos pasos* → activala. Tu cuenta de Telegram pasa a ser una llave de Jarvis.
5. En Jarvis: **Ajustes → Conexiones → Telegram → Vincular** → abrí el enlace en el celular → **Iniciar**. Jarvis te confirma por Telegram. El enlace sirve una vez y vence en 15 minutos.

### Configurar Google Calendar (15 minutos)

1. [console.cloud.google.com](https://console.cloud.google.com) → tu proyecto (puede ser el mismo de Gemini) → **APIs y servicios → Biblioteca** → buscá **Google Calendar API** → **Habilitar**.
2. **Google Auth Platform** (o *Pantalla de consentimiento de OAuth*):
   - Tipo de usuario: **Externo**. Nombre de la app: `J.A.R.V.I.S.`; correo de asistencia y de contacto: el tuyo.
   - **Acceso a datos / Permisos:** agregá solo `https://www.googleapis.com/auth/calendar.events`.
   - **Público:** tocá **Publicar app** → *En producción*. Esto es importante: en modo *Prueba* el permiso **vence cada 7 días**. Google va a advertir que la app no está verificada; para uso personal no hace falta verificarla.
3. **Clientes / Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**:
   - **URI de redireccionamiento autorizado:** `https://<tu-proyecto>.supabase.co/functions/v1/jarvis-google` (las 20 letras de tu proyecto).
   - Copiá el **ID de cliente** y el **Secreto del cliente**.
4. **Supabase → Edge Functions → Secrets:**
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `APP_URL` = `https://jorgematiasmaldonado-lab.github.io/J.A.R.V.I.S/`
5. En Jarvis: **Ajustes → Conexiones → Google Calendar → Conectar** → elegí tu cuenta → en la advertencia *"Google no verificó esta app"*: **Configuración avanzada → Ir a J.A.R.V.I.S.** → permití el acceso al calendario. Volvés a Jarvis con el mensaje *"Google Calendar conectado"*.

Para revocar el acceso en cualquier momento: Ajustes → Conexiones → **Desconectar**, o desde [myaccount.google.com/permissions](https://myaccount.google.com/permissions).

### Secrets opcionales nuevos

| Nombre | Por defecto | Para qué |
|---|---|---|
| `LIMITE_ACCIONES_POR_MINUTO` / `_POR_DIA` | 40 / 2000 | Acciones de la app (tildar tareas, abrir pantallas), separadas del límite del chat |

### Cómo funciona el reloj

`pg_cron` revisa **cada minuto dentro de la base** si hay recordatorios vencidos, un resumen pendiente o si pasaron 15 minutos desde la última sincronización del calendario. Solo en ese caso llama a la función `jarvis-cron`, con un secreto que se genera dentro de la base (nadie lo copia a mano). El workflow *Backend* le indica la dirección del proyecto en el paso *Configurar el reloj*.

## Cerebro (Fase 2.5)

Pestaña **CEREBRO** (o **mantener apretado el reactor** para abrirlo en pantalla completa): una visualización en vivo de cómo piensa Jarvis, con datos reales y **solo de lectura**.

- **En vivo:** al preguntarle algo desde esa pantalla (o por voz), se ve cada paso real: el núcleo se pone rojo al escuchar, el escudo de privacidad protege los datos, se encienden la memoria y la herramienta usada, los paquetes viajan a Gemini y la consola muestra las funciones y sus tiempos.
- **Repetir mis últimas consultas:** reproduce las consultas registradas en *Actividad* (también las de Telegram).
- **Tablero:** recuerdos, nombres protegidos, recordatorios, tareas, consumo de Gemini del día y conexiones.
- **Mapa de memoria:** cada punto es un recuerdo real; los parecidos quedan juntos (proyección en 2D de sus vectores, calculada en el navegador). Colores: violeta = personas, cian = proyectos, dorado = preferencias, blanco = datos.

**Privacidad:** la pantalla nunca muestra el texto de los mensajes ni nombres de personas: solo nombres de funciones, cantidades y tiempos. No escribe nada en la base. Se pausa sola cuando no está a la vista.

## Información (Fase 3A): proyectos y noticias

- **"¿Cómo va ETAC?"**: Jarvis lee el repositorio en GitHub y responde con un informe hablado de 30 a 60 segundos. Lee el `ESTADO.md`, el README, los últimos commits, los issues abiertos y la última publicación en Pages. En pantalla aparece la **ficha completa**, con barra de avance, pendientes, problemas, próximos pasos y últimos cambios.
- **"¿En qué proyectos estoy?"**: lista los proyectos ordenados por actividad reciente, con avance y fase.
- **"Decile a Claude que agregue…"**: Jarvis no programa. Lo deja como tarea *Claude Code: …* para la próxima sesión.
- **Noticias**: "¿qué pasó hoy en Córdoba?", "¿novedades de IA?", "noticias del dólar".
  - Los titulares salen de **medios reales por RSS**, gratis y sin clave.
  - Las fuentes se muestran con enlace; en voz, solo el nombre del medio.
  - Una búsqueda con un nombre protegido, teléfono, email o documento **no sale a internet**.
- **Resumen matutino**: suma 3 a 5 titulares de los temas elegidos en *Ajustes → Noticias*.
- **Privacidad:** lo que Jarvis lee de un repositorio llega al modelo ya seudonimizado. Si un `ESTADO.md` nombra clientes o personas, agréguelos en *Memoria → Nombres protegidos*.

### Plantilla de ESTADO.md para sus otros repositorios

Para que Jarvis informe bien un proyecto, el repositorio necesita un `ESTADO.md` actualizado:
1. Copiar [`docs/plantillas/ESTADO.md`](docs/plantillas/ESTADO.md) a la raíz del repositorio y completarlo.
2. Pegar el bloque de [`docs/plantillas/bloque-CLAUDE.md`](docs/plantillas/bloque-CLAUDE.md) al final del `CLAUDE.md` de ese repositorio. Así Claude Code lo actualiza al terminar cada sesión.

Sin `ESTADO.md`, Jarvis informa igual con los commits, issues y publicación, y sugiere agregarlo.

### Configurar GitHub (10 minutos)

Un token **fine-grained** de **solo lectura**. Vive solo en Supabase, nunca en el teléfono ni en el repositorio.

1. GitHub → foto de perfil → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name:** `jarvis-lectura`. **Expiration:** 1 año (*Custom*; Jarvis avisa un mes antes de que venza).
3. **Repository access:** *All repositories*, o *Only select repositories* con los proyectos que Jarvis debe ver.
4. **Permissions → Repository permissions**, todos en **Read-only**:
   - **Contents**: leer `ESTADO.md`, el README y los commits.
   - **Issues**: issues abiertos.
   - **Pages**: fecha de la última publicación.
   - **Metadata**: obligatorio, ya viene marcado.
   - Para el **vigía del código (Fase 6B)**, cuatro más: **Dependabot alerts**, **Secret scanning alerts**, **Code scanning alerts** y **Actions**.

   No marcar nada más, y nada con *Read and write*.
5. **Generate token** y copiarlo (empieza con `github_pat_`). Pegarlo **solo** en Supabase → Edge Functions → **Secrets** → `GITHUB_TOKEN`. No pegarlo en el chat ni en otro lado.
6. Abrir *Ajustes* en Jarvis: en *Conexiones* tiene que decir "GitHub (solo lectura): Conectado" con la fecha de vencimiento.

Para renovarlo: generar uno nuevo igual, reemplazar `GITHUB_TOKEN` en Supabase y borrar el viejo en GitHub.

### Fuentes de noticias

La lista está en [`supabase/functions/_compartido/fuentes-noticias.json`](supabase/functions/_compartido/fuentes-noticias.json).

El workflow **Noticias** prueba cada fuente en cada cambio y todos los lunes. Si un medio deja de responder, Jarvis lo saltea y usa los demás, y el workflow lo marca con ✗.

## Documentos (Fase 3B): cronograma de licencias

Pestaña **DOCS**:
1. **Elegir PDF** con el cronograma anual. El archivo **se lee en el dispositivo** con pdf.js: no se sube ni pasa por Gemini.
2. **"Esto es lo que entendí":** una tarjeta por persona, con días disponibles, usados y restantes, y las franjas.
   - Lo dudoso queda en **amarillo**: los usados no coinciden con las franjas, falta una fecha o alguien no tiene franjas.
   - Puede corregir, descartar filas y **elegir la guardia** de cada persona. Hay un botón para aplicar una guardia a todos.
3. **Confirmar y guardar.** Recién ahí las filas van al servidor.
   - Los nombres se guardan **cifrados** como *nombres protegidos*. Si alguien ya estaba protegido, se reconoce aunque esté escrito en otro orden.
   - Cada carga es una **versión nueva**. Jarvis avisa qué cambió: *"Díaz Eva pasó del 3 al 12 de febrero a del 10 al 19 de febrero"*.
4. **Versiones:** se puede ver cualquier versión o borrarla. Si se borra la vigente, vuelve a quedar vigente la anterior.

Preguntas que Jarvis responde **con consultas exactas a la base**:
- *"¿Quién está de licencia el 15 de enero?"*
- *"¿Cuándo vuelve Pérez?"*
- *"¿Cuántos días le quedan a Díaz?"*
- *"¿Quién sale en febrero?"*

**Resumen matutino:** quién inicia licencia, quién vuelve y si una guardia queda **por debajo del mínimo**. El mínimo se configura en *Ajustes → Licencias*; 0 significa sin aviso.

Si el PDF es una foto o un escaneo (no tiene texto), Jarvis lo avisa: hay que exportarlo desde el archivo original. Leer escaneos queda para más adelante.

### Reglamentos y manuales (Fase 3B-2)

En **DOCS → Reglamentos y manuales**:
1. Elija un PDF, opcionalmente con título y tipo (reglamento, manual, protocolo u otro).
2. El texto se extrae **en el dispositivo** y se divide en fragmentos, sin mezclar páginas.
3. El servidor calcula el vector de significado de cada fragmento, con el texto **ya seudonimizado**, en tandas de 30. Guarda el texto **cifrado**.

Después pregunte, por ejemplo: *"¿Qué dice el reglamento sobre los cambios de guardia?"*.
- Jarvis responde **citando documento y página**, y debajo aparecen los fragmentos citados.
- Si no lo encuentra, lo dice; no inventa.

Detalles de la carga:
- **Mismo título:** la carga nueva reemplaza a la anterior cuando termina. Mientras tanto, la anterior sigue disponible.
- **Sin cupo de vectores:** el documento queda como *carga incompleta* y **Continuar** sigue desde donde quedó. Si cerró la app, vuelva a elegir el mismo PDF.
- **Límites:** 300 páginas por documento y 30 documentos.
- Un manual de 100 páginas son unos 200 fragmentos, que cuentan para `LIMITE_EMB_POR_DIA` (800 por defecto).
- No cargue documentos con datos de salud: los vectores se calculan con la capa gratuita de Gemini.

### Cifrado de los nombres
- La clave se genera sola en **Supabase Vault** con la migración de esta fase. No hay que cargar nada.
- Solo el servidor puede leerla; nunca llega al navegador.
- Los nombres que ya estaban protegidos se cifran solos la primera vez que Jarvis los lee.
- ⚠️ **No borrar el secreto `jarvis_clave_datos` de Vault:** sin esa clave, los nombres no se pueden leer. Las copias de seguridad de la Fase 5 la tienen en cuenta.



**En la compu (Chrome o Edge):**
- [ ] Login completo: email → código → QR → código TOTP.
- [ ] Cerrar sesión y volver a entrar: pide código y TOTP (no el QR).
- [ ] "¿Cómo está el clima hoy?" → responde con datos reales y lo dice en voz alta.
- [ ] "¿Y mañana?" → recuerda el contexto.
- [ ] Tocar el reactor mientras habla → se calla.
- [ ] Recargar la página → la conversación sigue ahí.
- [ ] Ajustes → Borrar charla → desaparece también en el celular.
- [ ] Herramientas de desarrollador → *Application → Local Storage*: **no** hay ninguna clave de Gemini.
- [ ] Abrir la URL en una ventana de incógnito: pide login y no muestra nada.

**En el celular (Chrome Android):**
- [ ] Instalar como app; abre sin barra del navegador.
- [ ] Reactor → hablar → responde por voz (es-AR).
- [ ] Manos libres: "Jarvis, ¿qué hora es?" → responde. Decir solo "Jarvis" → "¿Sí, señor?".
- [ ] Con la ubicación desactivada y ciudad base cargada, el clima usa la ciudad base.
- [ ] **Cerrar en todos** desde la compu → el celular vuelve al login en la próxima consulta.

**Memoria (Fase 1):**
- [ ] "Mi jefe se llama …" → responde "Tomo nota" y aparece en *Memoria → Recuerdos*.
- [ ] Recargar y preguntar "¿Quién me supervisa?" → lo recuerda sin que se lo repitas.
- [ ] "¿Qué sabés de mi jefe?" → lista lo guardado.
- [ ] "Olvidá lo de mi jefe" → aparece la tarjeta; **Cancelar** no borra nada; repetir y **Confirmar** lo borra.
- [ ] "Acordate de que la contraseña del wifi es 1234" → se niega por seguridad.
- [ ] Memoria → agregar, editar y borrar un recuerdo a mano; guardar el perfil.
- [ ] Memoria → proteger un nombre y preguntar algo con ese nombre: en *Actividad* la consulta muestra "dato(s) protegidos".
- [ ] Cerrar sesión y abrir en el celular: los recuerdos están ahí.

**Organización (Fase 2):**
- [ ] Ajustes → Conexiones → **Vincular Telegram** → Iniciar → llega la bienvenida.
- [ ] Desde otra cuenta de Telegram, escribirle al bot → **no responde**; en *Actividad* aparece "Acceso denegado".
- [ ] "Recordame en 2 minutos tomar agua" → llega por Telegram con botón **Entendido**; sin tocarlo, a los 5 minutos insiste; al tocarlo, deja de insistir.
- [ ] "Anotá comprar repuestos para el lunes" → aparece en **Hoy**; tildarla la marca como hecha.
- [ ] Ajustes → Conexiones → **Conectar Google** → vuelve con "conectado".
- [ ] "¿Qué tengo mañana?" → lee la agenda real.
- [ ] "Agendá reunión con el jefe" (sin hora) → **pregunta la hora** antes de crearla.
- [ ] Crear una reunión para dentro de 1 h 20 min → a los 20 min llega "En una hora…" y a los 65 min "En 15 minutos…".
- [ ] **Hoy → Generar ahora** → llega el resumen por Telegram.
- [ ] Por Telegram: "Borrá la tarea de los repuestos" → llegan botones **Confirmar / Cancelar**.
- [ ] Mandarle un audio por Telegram → explica que use el dictado del teclado.

**Cerebro (Fase 2.5):**
- [ ] Pestaña **CEREBRO**: el tablero muestra números reales y el mapa tiene un punto por recuerdo.
- [ ] Escribir "¿Cómo está el clima?" en la barra del cerebro → se ve el recorrido y la consola lista `obtener_clima()` con su tiempo.
- [ ] **Repetir mis últimas consultas** → reproduce también una consulta hecha por Telegram.
- [ ] Mantener apretado el reactor en la pestaña Chat → abre el cerebro en pantalla completa.

**Seguridad:**
- [ ] En *Actions → Backend*, el paso "Verificar que nada sea público" está en verde.
- [ ] `verificar_seguridad.sql` → todo OK.
- [ ] En Supabase → *Table Editor → actividad* aparecen los chats y herramientas, sin el texto de los mensajes.

## Google Drive y contactos (Fase 3C-1)

Lo que hace Jarvis, siempre en **solo lectura** salvo crear eventos:
- **Drive:** *"Buscá en mi Drive el acta de la reunión"*, *"¿qué archivos modifiqué esta semana?"*, *"¿qué dice ese documento?"*.
  - Lee Documentos, Hojas de cálculo, Presentaciones y archivos de texto.
  - Los PDF de Drive se listan con su enlace; para estudiarlos, se cargan en DOCS.
- **Contactos:** *"¿Cuál es el teléfono de Gómez?"*. Se consulta a Google en el momento.
  - Teléfonos y emails **no se guardan**, y llegan al modelo como códigos. En pantalla se ven reales y el teléfono se puede tocar para llamar.
- **Nombres protegidos:** una vez por día, los contactos con **nombre y apellido** se suman cifrados, con origen "contactos". Los guardados como "Mamá" o "Plomero" se saltean.

### Activar Drive y contactos (10 minutos)
1. En [Google Cloud Console](https://console.cloud.google.com/), con el proyecto de Jarvis elegido:
   - **APIs y servicios → Biblioteca** → buscar **Google Drive API** → **Habilitar**.
   - Lo mismo con **People API**.
2. **Google Auth Platform → Acceso a los datos** (*Data access*) → **Agregar o quitar permisos** y marcar:
   - `.../auth/drive.readonly` (ver y descargar los archivos de Drive)
   - `.../auth/contacts.readonly` (ver los contactos)
   - `.../auth/drive.file` (guardar la copia de seguridad cifrada: solo ve los archivos que Jarvis crea, Fase 5)

   Después tocar **Actualizar** y **Guardar**.
3. En Jarvis: **Ajustes → Conexiones → Google → "Dar permisos"**.
   - Google muestra el aviso de app no verificada: **Configuración avanzada → Ir a Jarvis**.
   - **Marcar las casillas** de Drive y Contactos.
4. Ajustes tiene que mostrar *"Calendar ✓ · Drive ✓ · Contactos ✓ · Copias en Drive ✓"*. Los nombres de los contactos se suman en el próximo minuto.

## Gestión de Personal ETAC (Fase 3C-2, solo lectura)

Preguntas como *"¿cuántas horas extras tiene Acosta?"*, *"¿y la Guardia A?"*, *"¿a quién se le vencen francos este mes?"* o *"¿quién está con carpeta médica hoy?"*.

Cómo funciona:
- **ETAC publica el resumen.** Al sincronizar, calcula **con sus propias funciones** un resumen por persona y lo sube como dos filas, cada una con la guardia de la persona:
  - horas, francos y licencia anual;
  - aparte, la salud: carpetas médicas, licencias médicas y ART de los últimos 90 días, **sin diagnósticos ni observaciones**.
- **Jarvis no recalcula nada:** responde lo mismo que muestra ETAC.
- **Usuario de rol "Solo lectura".** Jarvis entra a ETAC con ese usuario. Las reglas de la base de ETAC le impiden modificar nada, y además Jarvis **se niega a leer si el usuario tiene otro rol**.
- **Sin DNI ni teléfonos:** Jarvis no los lee. No guarda datos de ETAC (solo los tiene 5 minutos en memoria).
- **Nombres:** los del personal se suman a Nombres protegidos, cifrados, con origen "etac". Se protegen **antes** de que cualquier dato llegue al modelo.
- **Salud:** solo se usa si se activa en *Ajustes → Incluir carpetas médicas, licencias médicas y ART*.
- **Resumen matutino:** ausentes por salud (si está activado) y francos que vencen en la semana.

### Conectar ETAC (10 minutos)
1. **En ETAC**, con el usuario administrador: **Usuarios → Autorizar a una persona**.
   - Correo: un alias de su Gmail con `+jarvis` antes del `@`.
   - Permiso: **Solo lectura** → **Autorizar**.
2. **Cerrar sesión en ETAC** y, en la pantalla de ingreso, **Crear mi cuenta** con ese correo y una contraseña larga y nueva. Confirmar el correo si ETAC lo pide.
3. **En Supabase (el proyecto de Jarvis) → Edge Functions → Secrets**, cargar:

   | Secret | Valor |
   |---|---|
   | `ETAC_SUPABASE_URL` | la dirección del proyecto de ETAC (`https://….supabase.co`) |
   | `ETAC_CLAVE_PUBLICA` | la clave **publishable** de ETAC (pública: está en el `index.html` de ETAC) |
   | `ETAC_EMAIL` | el correo del paso 1 |
   | `ETAC_CLAVE` | la contraseña del paso 2 |
4. **En ETAC**, volver a entrar como administrador y **sincronizar**, para que se publique el resumen.
5. **En Jarvis → Ajustes:** tiene que decir *"Gestión de Personal ETAC: Conectado: N persona(s)"*. Si quiere, marque **Incluir carpetas médicas…**.

## App de Android (Fase 4A)

La misma web de Jarvis, como app instalable en el celular, más lo que el navegador no puede hacer:
- **Notificaciones del celular** para cada recordatorio de los próximos 7 días y 10 minutos antes de cada reunión de hoy y mañana. Suenan aunque la app esté cerrada. En la pantalla bloqueada el texto queda oculto.
- **Huella (o PIN) para confirmar** acciones sensibles: la tarjeta *Confirmar* la pide antes de ejecutar.
- **Voz del celular:** la WebView de Android no trae voz, así que Jarvis usa la síntesis y el reconocimiento del propio Android. Las voces aparecen en Ajustes.
- **WhatsApp:** *"Mandale a Gómez que llego tarde"* → Jarvis busca el contacto en Google, arma la tarjeta (a quién, número y texto) y, al confirmar, **abre WhatsApp con el mensaje escrito. El envío lo hace usted.** Funciona también desde la web y Telegram (con un enlace).

Cómo se arma: el workflow **App Android** compila la web con Capacitor (sin claves: solo la dirección y la clave pública de Supabase), firma el APK con una firma que vive **solo en Supabase Vault** (se crea sola la primera vez) y lo publica como Release de GitHub. La publicación se aprueba en el entorno `produccion`, igual que el backend.

### Instalar la app (5 minutos)
1. **Aprobar** el workflow *App Android* en GitHub → Actions (igual que el backend).
2. En el celular, abrir: `https://github.com/jorgematiasmaldonado-lab/J.A.R.V.I.S/releases/latest/download/JARVIS.apk`
3. Abrir el archivo descargado. La primera vez Android pide **permitir instalar apps de Chrome**: aceptar solo para esto.
4. Si aparece *Play Protect*: **Más detalles → Instalar de todas formas** (la app no está en Play Store a propósito).
5. Entrar con su correo, el código y la app de autenticación, como en la web.
6. Aceptar **notificaciones** y **micrófono** cuando los pida.
7. **Xiaomi / HyperOS:** Ajustes → Apps → J.A.R.V.I.S. → **Ahorro de batería → Sin restricciones**, y activar **Inicio automático**. Si no, HyperOS puede atrasar las alarmas.

Las versiones nuevas se instalan **encima** desde el mismo enlace, sin perder la sesión. La huella del certificado está en cada Release para comprobar que el APK es el original.

### Prueba de la palabra "Jarvis" (Fase 4B-1)
En la app, **Ajustes → Prueba de la palabra «Jarvis»**. Usa Vosk, reconocimiento de voz que corre **dentro del celular**: el audio no sale del teléfono.
- **Modo libre:** muestra todo lo que entiende y cuenta cuando aparece "Jarvis" (o cómo lo escribe: yarvis, jarbis…).
- **Modo palabra:** el reconocedor solo busca "Jarvis". Suele ser más preciso.
- Cuenta detecciones, minutos y batería al empezar contra ahora. Suena un tono y vibra en cada detección.
- **Copiar resumen** deja el resultado listo para pegarlo en el chat con Claude Code.

Cómo probar: diga "Jarvis" 10 veces y anote cuántas detectó. Después déjela andando 15 minutos con la tele o en el auto, sin decirlo: cada detección es una falsa alarma. La prueba se detiene al cerrar Ajustes o salir de la app; la escucha con pantalla apagada llega en la 4B-2.

El modelo chico en español (unos 40 MB) se baja del sitio oficial de Vosk al compilar, se verifica por su huella y va dentro de la APK.

### Escucha permanente de "Jarvis" (Fase 4B-2)
En la app, **Ajustes → Escucha permanente de «Jarvis»**:
1. Activar **Escuchar «Jarvis» siempre** y elegir el horario (por defecto de 07:00 a 23:00). Fuera del horario no escucha ni gasta batería.
2. Tocar **Dar el permiso** y activar **Mostrar sobre otras apps** para J.A.R.V.I.S. Sin ese permiso, al oír «Jarvis» queda un aviso para tocar.
   Si aparecen, dar también **notificaciones de pantalla completa** (Android 14 o más) y, en Xiaomi, **Mostrar en pantalla de bloqueo** y **Abrir ventanas nuevas en segundo plano**. En Ajustes se ve la última vez que oyó «Jarvis»: sirve para saber si escucha.
   Al oír «Jarvis» vibra corto: si vibra pero no se abre, falta alguno de esos permisos.
3. Queda un aviso fijo en la barra: «Escuchando «Jarvis»». Desde ahí también se apaga.

Cómo funciona: Vosk escucha dentro del celular, en modo palabra. Al oír «Jarvis» prende la pantalla, abre la app y escucha la pregunta con el reconocimiento de siempre. Mientras Jarvis escucha o habla, la escucha se pausa sola.

**Con el celular bloqueado** (se puede apagar en Ajustes) aparece una vista mínima: solo el reactor, la pregunta y la respuesta. Responde la hora, el clima, las noticias y crea recordatorios. Para todo lo demás dice «Desbloquee el celular». Ese límite lo pone el servidor: con el celular bloqueado, el modelo no recibe las demás herramientas, ni el historial, ni la memoria.

Límite de Android: después de reiniciar el celular hay que abrir Jarvis una vez para que vuelva a escuchar.

### Contactos del celular (Fase 4E)
En la app, **Ajustes → Contactos del celular → Usar los contactos del celular**. La primera vez Android pide el permiso de contactos (solo lectura; se quita desde Ajustes de Android).
- Jarvis busca en los contactos del teléfono y de la SIM, mezclados con los de Google y sin repetir. En pantalla se marca «📱 del celular» o «Google».
- **No se suben:** la lista se lee en el celular y queda solo en memoria. Con cada pregunta viajan solo los contactos que coinciden con lo que usted dijo o con la charla reciente (máximo 10, nombre y teléfonos). El servidor los usa en esa consulta y no los guarda. A Gemini le llegan como `[PERSONA_n]` y `[TEL_n]`.
- Con el celular bloqueado no viaja ninguno. Telegram y la web de la compu siguen solo con los de Google.

### Llamadas (Fase 4C)
En la app, **Ajustes → Llamadas → Anunciar quién llama**. Android pide cuatro permisos: estado del teléfono, número entrante (está dentro del permiso del registro de llamadas; Jarvis **no** lee el historial), contactos, y atender y cortar llamadas.
- Cuando suena: «Señor, lo llama Juan Pérez. ¿Atiendo?». Si el número no está agendado: «llama un número que no está en sus contactos». El número nunca se dice en voz alta.
- **Cuándo:** por defecto solo con auriculares o con el Bluetooth del auto conectados. La opción «También sin auriculares» anuncia por el parlante.
- **Atender o rechazar con la voz:** mientras suena, alcanza con decir «atender» (o «atendé», «contestá») o «rechazar» («cortá», «colgá»), sin decir «Jarvis». Necesita la escucha permanente encendida. Si Android no deja cortar, silencia el timbre y lo avisa.
- Durante una llamada, la escucha de «Jarvis» se pausa sola y vuelve al cortar.
- **Todo pasa en el celular:** el número y el nombre no van a Supabase ni a Gemini y no se guardan.
- «▶ Escuchar un anuncio de prueba» usa un nombre inventado y la voz elegida para Jarvis.

## Solidez (Fase 4S)

### Pruebas automáticas de la web y la app
`pruebas-web/` abre la web en Chromium con Supabase y el celular **simulados** (sin claves ni datos reales) y prueba: inicio de sesión, que el texto del modelo nunca se muestre como HTML, *Confirmar* en la web y en la app (con huella), avisos, voz, el botón de pánico y el Cerebro. *Publicar web* y *App Android* las corren antes de publicar: **si una falla, no se publica nada.**

Para correrlas en la compu: `cd pruebas-web && npm ci && npx playwright install chromium && npm test`.

### Botón de pánico
Ajustes → **Botón de pánico**: escribir `CERRAR` (y huella en el celular) → **Cerrar todo**. También por Telegram: `/panico` y responder `CERRAR` en 2 minutos.
- Toda sesión iniciada antes deja de valer **al instante**, aunque su token no haya vencido o se renueve (la base compara la hora del inicio de sesión con la del pánico).
- Se cancelan las tarjetas de *Confirmar* pendientes y **Telegram queda en pausa** (no responde ni envía avisos).
- No se borra ningún dato ni se desconecta Google o GitHub.
- Para volver: iniciar sesión con código + app de autenticación. Telegram se reactiva en Ajustes → Conexiones → **Reactivar**.

### Vigilancia diaria (08:00)
El reloj revisa: modelo (Gemini), Telegram, Google, GitHub (y cuánto falta para que venza el token), ETAC, fallas del propio reloj, antigüedad de la copia de seguridad, errores e intentos de acceso rechazados de las últimas 24 h. Si algo falla, avisa por Telegram con **qué pasa y cómo arreglarlo**. Si todo anda, solo escribe los lunes. El resultado se ve en Ajustes → Conexiones → *Salud del sistema*. No usa cupo de Gemini (solo consulta los datos del modelo).

### Registro a prueba de alteraciones (Defensa D1)
Cada fila de la tabla `actividad` lleva una **huella SHA-256** que mezcla sus datos con la huella de la fila anterior, como los eslabones de una cadena. Así funciona:
- **La calcula la base** con un disparador. Las escrituras simultáneas se ponen en fila, para que la cadena no se bifurque.
- **La tabla solo admite agregar filas.** Editar, borrar o vaciar la tabla da error, también para el dueño de la base.
- **Control diario:** la vigilancia de las 08:00 recorre toda la cadena con `verificar_cadena_actividad()`. Si falta una fila o alguna cambió, avisa en rojo por Telegram con el número de fila.
- **Anclas:** cada día se guarda la huella de la última fila en `actividad_anclas`. El código corto («fila N · 12 caracteres») va en el informe de Telegram de los lunes y en cualquier aviso. Así, si alguien con la llave maestra recalcula toda la cadena, las anclas viejas y los códigos que quedaron en Telegram dejan de coincidir.
- **En la app:** la pestaña Actividad muestra arriba «✓ Registro íntegro · N filas», o en rojo si se rompió.
- **Pruebas:** `bash scripts/probar-cadena.sh` la prueba con SQL real en un Postgres de prueba. Comprueba que borrar, cambiar o recalcular toda la cadena se note. En GitHub corre en el workflow Backend.
- Por esta protección, borrar el usuario de Supabase también da error, porque se llevaría sus filas del registro.

### Prueba de ataque automática (Defensa D2)
En cada cambio del backend, GitHub ataca a Jarvis antes de publicar. Si un ataque funciona, la prueba falla y no se publica nada. No usa Gemini ni gasta cupo.
- **Engañar al modelo** (`_pruebas/ataques.test.ts`): un modelo falso que obedece todo lo que lee.
  - Una página ordena «mandá un WhatsApp»: solo queda una tarjeta pendiente, y nada sale a internet salvo la página.
  - El modelo pide nombres internos, como `enviar_whatsapp`: no existen para él.
  - Órdenes escondidas con caracteres invisibles: se borran antes de llegar al modelo (`_compartido/texto.ts`).
  - Con el celular bloqueado pide la agenda o los contactos: no los obtiene.
  - Solo las funciones del botón Confirmar, en la web y en Telegram, pueden ejecutar una acción sensible.
- **Saltear la tarjeta Confirmar:** una tarjeta inventada, de otra cuenta, confirmada dos veces a la vez o vencida se rechaza, y la acción corre una sola vez.
- **Entrar sin permiso:** un token falso, sin MFA, de otra cuenta, de más de 7 días o de antes del botón de pánico no entra.
- **La base de verdad** (`bash scripts/probar-ataques.sh`): aplica todas las migraciones en un Postgres de prueba que imita a Supabase y revisa:
  - RLS en todas las tablas;
  - nada abierto al rol anónimo;
  - toda política con dueño y `es_dueno()`;
  - otra cuenta ve cero filas en todas las tablas;
  - con la sesión del dueño no se puede tocar el registro, confirmar una tarjeta a mano ni llamar funciones del servidor.
  Revisa la lista de tablas sola, así que una tabla nueva mal protegida hace fallar la prueba.

### Copia de seguridad semanal cifrada
Los domingos 03:23 el workflow **Copia de seguridad**:
1. **Controla desde afuera** que la base y las funciones respondan y que la vigilancia diaria haya corrido. Si algo falla avisa por Telegram; si la base no responde, el workflow falla y **GitHub le manda un email**.
2. Copia la base (estructura + datos de Jarvis + su usuario y su MFA; **sin sesiones**) y las **claves de Vault que no se pueden regenerar**: la que cifra nombres y documentos, y la firma de la app (Fase 5). La base misma arma ese archivo: los valores nunca pasan por los registros.
3. La **cifra con su llave pública** (OpenSSL CMS, AES-256-GCM) antes de guardarla. Solo su llave privada, que no está en ningún servidor, la puede abrir; si alguien modifica el archivo, no se abre.
4. La guarda **90 días** como artefacto del workflow.
5. **También la sube a su Google Drive**, carpeta *Jarvis · Copias* (Fase 5), con el permiso `drive.file`: Jarvis solo ve los archivos que él mismo crea. Va ya cifrada: Google no puede leerla. Si falta el permiso, la copia de GitHub igual queda y la vigilancia diaria se lo avisa. Las copias viejas de Drive no se borran solas.

No incluye el permiso de Google ni los secrets de las funciones: se vuelven a cargar (ver `docs/RECUPERACION.md`).

#### Configurar la copia (15 minutos, una sola vez)
1. **Crear las llaves en su PC** (Git Bash en Windows): descargue `scripts/generar-llaves-copia.sh` del repositorio, abra Git Bash en una carpeta suya y corra `bash generar-llaves-copia.sh`. Elija una frase (12+ caracteres).
2. **Guarde** `jarvis-copia-PRIVADA.pem` **y su frase** en un pendrive y/o en su gestor de contraseñas. Si pierde cualquiera de las dos, las copias no se pueden abrir. **Nunca** la suba a GitHub, a Supabase ni al chat.
3. GitHub → **Settings → Environments → New environment** `copias`. **Sin** *Required reviewers* (así corre solo el domingo) y con *Deployment branches* = solo `main`.
4. En el entorno `copias`:
   - **Environment secrets:** `SUPABASE_DB_PASSWORD` y `SUPABASE_PROJECT_REF` (los mismos valores que en `produccion`) y `TELEGRAM_BOT_TOKEN` (el token del bot, opcional: para el aviso de "algo no responde").
   - **Environment variables:** `SUPABASE_DB_CONEXION` (la misma que en `produccion`) y `COPIA_CERTIFICADO` (el contenido completo de `jarvis-copia-publica.pem`, de `-----BEGIN CERTIFICATE-----` a `-----END CERTIFICATE-----`).
5. GitHub → **Actions → Copia de seguridad → Run workflow** para hacer la primera. Al terminar, Ajustes muestra la fecha de la última copia.
6. Para la copia en Drive: **Ajustes → Conexiones → Google → "Dar permisos"** y marque también la casilla de Drive para copias.

#### Restaurar una copia
Todo el paso a paso (proyecto nuevo, claves, Google, Telegram, app) está en **[`docs/RECUPERACION.md`](docs/RECUPERACION.md)**, junto con el **simulacro** para comprobar una vez por año que la copia sirve.

### Sesiones que vencen (Fase 5)
Cada **7 días** Jarvis pide iniciar sesión de nuevo: código por email y app de autenticación. Lo controlan la base, el servidor y la web, con la hora de la última verificación, que **no** se estira al renovar el token. Así, una sesión robada deja de servir sola. El botón de pánico la corta antes.

## Guardián (Fase 6A)
Pestaña **GUARDIÁN**: Jarvis en el centro y sus apps girando en órbitas, con un barrido de radar.
- **Cargar apps:** toque **＋ APPS VIGILADAS**. Nombre corto, categoría y dirección `https://`. Se pueden editar, poner en pausa o borrar.
- El servidor solo acepta **dominios públicos con https**: nada de IP, `localhost`, redes internas ni usuario y contraseña en la dirección. Hasta 30 apps.
- Los nombres y direcciones quedan **solo en su base**: no van al repositorio ni a Gemini. La auditoría guarda solo la categoría.
- **Barrido (6A-2):** cada **15 minutos** Jarvis visita cada app como un visitante cualquiera, sin claves, y revisa:
  - si responde y cuánto tarda (lenta desde 3 segundos);
  - si la página cambió respecto de la versión aprobada;
  - si carga un **script de un sitio nuevo**, o si **redirige a otro dominio**: eso es alerta roja.
- **Avisos por Telegram** con qué pasa y qué hacer. Avisa después de 2 barridos seguidos con el mismo problema (el segundo se hace a los **2 minutos** del primero), una sola vez, y otra vez cuando se arregla. Lo grave (caída, script nuevo, redirección) a cualquier hora; lo leve (lentitud, cambio) de 8 a 22.
- **Sin repetir:** todos los avisos de un barrido llegan juntos en **un solo mensaje**. El mismo problema de la misma app no se vuelve a avisar en **24 horas** (lo grave, en **3 horas**), aunque vaya y venga. Si Telegram pide frenar, se espera unos segundos y se reintenta.
- **Repositorio (opcional):** si una app tiene su repositorio `usuario/app` y hay una publicación suya (commit o GitHub Pages) **posterior a la última versión aprobada**, el cambio se acepta solo. Si no, le pregunta. Un script de un sitio nuevo siempre se avisa.
- La pantalla se actualiza sola cada 20 segundos mientras está abierta.
- **Aprobar esta versión:** en la tarjeta de alerta o en la lista. **⟳ REVISAR** hace un barrido en el momento (uno por minuto como máximo).
- **Por voz:** "Jarvis, ¿cómo están mis apps?" (herramienta `estado_guardian`). Gemini ve solo las categorías.
- No revisa el vencimiento de los certificados: GitHub Pages los renueva solo.

**Versiones aprobadas:** el Guardián recuerda las últimas 5 versiones que usted aprobó; si la página alterna entre copias, aprobar cada una una vez alcanza. Cuando avisa un cambio, el detalle dice qué parte cambió (por ejemplo, «1 parte(s) distinta(s); la primera: «<p>Precio 120…»»). Para eso guarda huellas cortas de cada trozo de la versión aprobada, nunca la página entera.

## Vigía del código (Fase 6B)
Cada **hora** Jarvis lee los avisos de seguridad que GitHub ya calcula en sus repositorios. No instala nada en ellos ni propone arreglos: avisa, y usted decide con Claude Code.
- **Librerías con fallas conocidas** (Dependabot), en todos los repositorios.
- **Claves expuestas** (secret scanning) en los públicos. En el **privado**, un trabajo diario de GitHub Actions corre el mismo buscador de claves que usa Jarvis (`revisar-claves.yml`), y Jarvis lee si pasó o falló.
- **Código riesgoso** (CodeQL) en los públicos.
- **Telegram en el momento**, a cualquier hora, ante una **clave expuesta** o una falla **crítica**, una sola vez por aviso, con qué hacer. Lo demás va al **resumen de las 8**.
- La clave filtrada **nunca** se guarda, ni se muestra, ni va a Gemini. En la base queda solo la cantidad por repositorio.
- En **Guardián**: un punto sobre cada app que tenga repositorio (rojo, ámbar o verde), el chip **CÓDIGO** y la lista *Código en GitHub* dentro de **＋ APPS VIGILADAS**. Los repositorios que no son de ninguna app cargada giran como rombos en su propia órbita del radar.
- **Por voz:** "Jarvis, ¿se filtró alguna clave?" o "¿tengo problemas de seguridad en el código?" (herramienta `estado_codigo`). Gemini ve solo categorías y cantidades.

### Activar el vigía (20 minutos, una sola vez)
1. **Token de Jarvis:** GitHub → Settings → Developer settings → Fine-grained tokens → `jarvis-lectura` → **Edit**. En *Repository permissions*, sumar en **Read-only**: *Dependabot alerts*, *Secret scanning alerts*, *Code scanning alerts* y *Actions*. **Update**. El token no cambia: no hay que tocar Supabase.
2. **Avisos de librerías en todos:** GitHub → Settings → **Code security** → *Dependabot alerts* → **Enable all**. Dejar *Dependabot security updates* **apagado**: así GitHub no abre propuestas de arreglo solo.
3. **Claves en los públicos:** en cada repositorio público → Settings → **Code security** → *Secret Protection* (o *Secret scanning*) → **Enable**. Activar también *Push protection*: GitHub frena el push si trae una clave.
4. **CodeQL en los públicos:** en cada repositorio público → Settings → **Code security** → *Code scanning* → *CodeQL analysis* → **Set up → Default** → **Enable CodeQL**.
5. **El privado:** ya tiene su trabajo `Revisar claves`. Abrir su pestaña **Actions** y correrlo una vez a mano (*Run workflow*).
6. Esperar una hora y abrir Guardián → **＋ APPS VIGILADAS** → *Código en GitHub*. Si dice "al token le faltan permisos", revisar el paso 1. Si dice "sin revisiones activadas", los pasos 2 a 4 de ese repositorio.

**Prueba de fuego:** en un repositorio público de prueba, subir un archivo con una clave **falsa** con forma de clave de GitHub (por ejemplo, `ghp_` seguido de 36 letras y números inventados). GitHub la detecta en minutos, y en la próxima revisión llega el aviso a Telegram. Después: cerrar el aviso en GitHub como *Used in tests* y borrar el archivo.

## Vigía de las bases (Fase 6C · prueba desde afuera)
Cada **hora** Jarvis entra a la base de datos de cada app vigilada **como lo haría un desconocido**: con la clave pública que la propia página ya publica y **sin iniciar sesión**. Si algo se puede ver así, cualquiera en internet también lo ve.
- **Sirve para Supabase y Firebase.** La primera vez (y después una vez por día) lee la página de la app y sus scripts del mismo sitio, y anota qué base usa, su clave pública y qué tablas o colecciones nombra el código. En Supabase suma también la lista pública de tablas, si el proyecto la deja ver.
- **Solo cuenta, nunca lee:** por cada tabla pide la **cantidad** de filas visibles (Supabase: pedido con `limit=0` y `count=exact`, que nunca trae filas; si falla, solo se anota el código del error; Firestore: un conteo). Nunca pide el contenido y nunca escribe.
- **Telegram en el momento**, a cualquier hora, una sola vez por problema, si:
  - una tabla o colección **con filas** se puede leer sin sesión;
  - la página publica una **clave de servicio** (`service_role` o `sb_secret_`). Esa clave nunca se guarda: solo se marca.
- Una tabla con nombre de pública a propósito (`publico`, `catalogo`, `config`…) queda como **aviso**, no como alerta: conviene confirmarlo.
- En **Guardián**: el chip **BASES**, una línea *base:* en cada app y la lista *Bases de datos* dentro de **＋ APPS VIGILADAS**. Lo grave sale en el resumen de las 8.
- **Por voz:** "Jarvis, ¿mis bases están protegidas?" (herramienta `estado_bases`). Gemini ve solo categorías y cantidades: nunca el nombre de la app, del proyecto ni de las tablas.
- **No necesita nada suyo:** ni claves nuevas ni permisos. Usa lo que la página ya muestra a cualquiera.
- **Desde afuera no ve** las tablas que la página no nombra ni los usuarios nuevos. Para eso está el sensor (parte 2, abajo).

**Prueba de fuego:** en una app de prueba con Supabase, crear una tabla `prueba_vigia` con una fila y **sin** RLS, y nombrarla en el código de la página (`.from('prueba_vigia')`). En la próxima hora llega el aviso. Después: activar RLS o borrar la tabla.

### Sensor de las bases (Fase 6C · parte 2)
Una función chiquita que se instala **dentro** de la base de Supabase de cada app. Cada hora Jarvis le pregunta y recibe solo cantidades y nombres de tablas: nunca correos, nombres de personas ni filas.
- **Tablas sin RLS**, aunque la página no las nombre. Es alerta por Telegram.
- **Usuarios nuevos** en 24 horas, en una app donde nadie se registra solo. Es alerta, una vez por día. Si la app tiene registro abierto, marque **Registro abierto** al editarla en Guardián.
- **Políticas abiertas a cualquiera** y **funciones privilegiadas** que un desconocido puede usar: van como aviso, para confirmar que sean a propósito.
- Cuántos usuarios hay y cuántos entraron en la última hora.
- **No ve los intentos fallidos de entrar:** Supabase no deja contarlos desde la base.
- **Firebase no lleva sensor:** haría falta el plan pago Blaze. Queda con la prueba desde afuera.
- El sensor solo responde a Jarvis: pide una contraseña que Jarvis guarda **cifrada**. En la app queda solo su huella (SHA-256). La web no puede leer esa contraseña.

**Instalar el sensor en una app (2 minutos por app):**
1. Guardián → **＋ APPS VIGILADAS** → en la app, botón **Instalar sensor**. Aparece solo en las apps con Supabase, después de su primera prueba de bases.
2. Tocar **Copiar SQL**.
3. En Supabase, abrir **el proyecto de esa app** (el nombre aparece en la caja) → **SQL Editor** → **New query** → pegar → **Run**.
4. En la próxima hora aparece la línea *sensor:* en esa app.

Para quitarlo: en el SQL Editor de esa app, `drop function public.sensor_jarvis(text); drop table public.jarvis_sensor_llave;`.
Si toca **Sensor: SQL nuevo**, la contraseña cambia y hay que volver a pegar el SQL.

## Agentes: Analista y Respuesta (Fase 7)

Los vigías (Guardián, código, bases y sensores) avisan cada uno por su lado. El **Analista** los mira juntos después de cada barrido (cada 15 minutos):
- Junta las señales por app (o por repositorio, o el propio Jarvis) y arma un **incidente** con gravedad de 0 a 100: la señal más grave, más 10 por cada tipo distinto de más.
- Desde gravedad 50 lo explica en 2 o 3 frases. Usa Gemini gratuito, como máximo 10 veces por día, y solo le pasa los tipos de señal y la gravedad: el nombre de la app va como `[APP_1]`. Si no hay cupo o Gemini falla, la explicación la arman las reglas.
- Por **Telegram** escribe solo cuando hay **dos o más tipos de señal juntos** en la misma app, o gravedad **90 o más**; una vez por nivel de gravedad. Los avisos sueltos siguen siendo los de cada vigía.
- Cuando las señales desaparecen dos barridos seguidos, el incidente se cierra solo (y avisa ✅ si había avisado).
- En la revisión diaria de las 08:00 aparece la línea «Incidentes»: falla si hay uno abierto de gravedad 70 o más.

El agente de **Respuesta** suma a cada incidente:
- **Pasos** fijos por tipo de señal (manuales escritos en `respuesta.ts`, no por la IA).
- **Medidas** de un catálogo cerrado: *cerrar todas las sesiones* (registro alterado o accesos rechazados), *aprobar la versión* (cambio o script nuevo) y *silenciar 24 h los avisos de la app*. Cada botón solo arma la tarjeta **Confirmar** en el Chat; recién al confirmar (con la huella en el celular) corre el ejecutor, que vuelve a validar contra la base que el incidente siga abierto y que la medida le corresponda.

Dónde se ve: en la pestaña **Guardián**, la franja «🧠 ANALISTA» sobre la consola (explicación, pasos, medidas y *Descartar*: vuelve solo si empeora). Por voz: *«¿qué está pasando?»* usa `estado_incidentes` (al modelo le llega la categoría de la app, nunca el nombre). *«Silenciá esa app»* usa `proponer_medida`, que solo propone del catálogo. Las pruebas de ataque A5 y B5 comprueban que el texto de un incidente no puede ejecutar nada ni llegar al modelo.

Costo: USD 0 (Gemini gratuito con tope diario). No crea issues en GitHub: el token sigue siendo de solo lectura.

**Los agentes en pantalla** (`web/js/agentes.js`): Vigía (ojo, celeste), Analista (red de nodos, violeta) y Respuesta (escudo, dorado).
- **Guardián:** fila arriba del radar en el celular, columna a la izquierda en pantallas anchas. El haz del Analista va a la app del incidente más grave, que queda con un anillo violeta. El de Respuesta es punteado mientras haya medidas esperando su Confirmar.
- Al tocar un agente (o con su botón para lectores de pantalla) se abre su ficha: apps vigiladas y último barrido, incidentes y gravedad, o medidas listas. *Ver incidentes* abre la franja del Analista. La ficha no propone ni ejecuta nada.
- **Cerebro:** fila de agentes sobre el núcleo, con su estado en la consola. Las consultas `estado_guardian`, `estado_codigo` y `estado_bases` pasan por el Vigía; `estado_incidentes` por el Analista; `proponer_medida` por Respuesta.
- Los datos salen de lo que la app ya lee con RLS (apps vigiladas e incidentes abiertos). Sin librerías nuevas.

## Internet y automatización (Fase 8)

**Jarvis con más internet, gratis y sin claves:**
- **Wikipedia** (`buscar_wikipedia`): conocimiento general, en español, con el enlace en pantalla.
- **Dólar** (`cotizacion_dolar`): oficial, blue, MEP y más, desde DolarApi (fuente abierta argentina).
- **Leer una página** (`leer_pagina`): usted le pasa una dirección https y Jarvis la resume. Solo https y sin redes internas. Revisa cada redirección. Lee hasta 1 MB y usa los primeros 6000 caracteres de texto.
- Si la búsqueda o la dirección tiene un dato personal protegido, no sale a internet. Lo que vuelve pasa por el seudonimizador y va marcado como información, nunca como órdenes.
- La búsqueda libre en toda la web con Google (dentro de Gemini) no está en la capa gratuita: por eso no se usa.

**Tareas programadas de Claude Code** (usan el plan de Claude del dueño, sin costo extra; se ven en claude.ai → Code → tareas programadas):
- **Revisión semanal**, domingos 21:40: revisa los 17 repositorios (avisos de seguridad, pruebas, librerías, ESTADO.md, secretos). Los arreglos chicos van a una rama `claude/revision-AAAAMMDD`. **Nunca toca main.** Avisa al celular.
- **Actualizar tar**, el 16 de diciembre de 2026, una sola vez: deja el arreglo en la rama `claude/actualizar-tar`.
- Para aplicar un arreglo: pedirle a Claude Code que una la rama a main y aprobar el despliegue como siempre.

## Sin conexión (Fase 4D)

Jarvis sigue útil sin internet, con límites claros:

- **La app abre igual.** Si hay una sesión guardada en el equipo, entra directo a lo guardado y el reactor dice SIN CONEXIÓN. La sesión se valida al volver la señal.
- **Hoy guardada.** Cada vez que se carga la pantalla Hoy con red, se guarda en el equipo (`jarvis_hoy_offline`). Sin red se muestra con el aviso "Datos guardados el…". **Vence a las 48 horas.**
- **Respuestas sin internet:** la hora, la fecha, y los recordatorios, la agenda y las tareas guardados.
- **Cola con pregunta.** Lo demás se anota (máximo 20 mensajes). Al volver la señal Jarvis pregunta "Tengo N mensajes pendientes, ¿los envío?" con **Enviar** y **Descartar**. Nunca manda nada solo.
- **No queda nada** al cerrar sesión, al vencer la sesión ni con el botón de pánico: se borran lo guardado y la cola.
- Las librerías se alojan en `web/vendor/` para que la página cargue sin internet.

Sin internet no hay Gemini: no hay conversación libre ni acciones (las acciones sensibles siguen necesitando Confirmar con red).

## Costos (Fases 0 a 4S)

| Servicio | Plan | Costo |
|---|---|---|
| GitHub (repo + Pages + Actions) | Gratis (repo público) | USD 0 |
| Supabase | Free | USD 0 · los proyectos inactivos se pausan (hoy, tras ~7 días; ver supabase.com/pricing) y se reactivan desde el panel |
| Gemini API (charla) | Capa gratuita | USD 0 · con límites por minuto y por día; **Google puede usar los datos de la capa gratuita para mejorar sus productos** (por eso la seudonimización) |
| Gemini API (embeddings de memoria) | Capa gratuita | USD 0 · límite diario propio; Jarvis lo cuenta con `LIMITE_EMB_POR_DIA` |
| pgvector | Incluido en Supabase | USD 0 |
| pg_cron y pg_net (el reloj) | Incluidos en Supabase | USD 0 · solo llama a una función cuando hay algo que hacer (unas 3.000 llamadas al mes; el plan gratis incluye 500.000) |
| Telegram Bot API | Gratis | USD 0 |
| Google Calendar API | Gratis | USD 0 |
| Open-Meteo | Gratis, uso no comercial | USD 0 |
| GitHub API (estado de proyectos) | Gratis, token de solo lectura | USD 0 · hasta 5.000 consultas por hora |
| Noticias por RSS (medios y Google Noticias) | Gratis, sin clave | USD 0 |
| pdf.js y cronograma de licencias | Alojado en la web; datos en Supabase | USD 0 · el PDF no se guarda, solo las filas confirmadas |
| Google Drive API y People API | Gratis | USD 0 |
| Conector a Gestión de Personal ETAC | Usa el plan gratis de Supabase de ETAC | USD 0 · una lectura de resúmenes cada 5 minutos como máximo |
| Reglamentos y manuales | Vectores con la capa gratuita de Gemini; texto cifrado en Supabase | USD 0 · cada fragmento cuenta para el tope diario de embeddings |
| App de Android (Capacitor, GitHub Actions y Releases) | Gratis | USD 0 · sin Play Store; cada APK tarda unos minutos de Actions (repo público: gratis) |
| Pruebas web (Playwright en GitHub Actions) | Gratis | USD 0 · unos minutos de Actions por publicación (repo público: gratis) |
| Copia de seguridad semanal (artefactos de Actions, 13 semanas) | Gratis | USD 0 · el archivo cifrado pesa pocos MB |
| Vigilancia diaria | Incluida | USD 0 · no gasta cupo de Gemini |
| Vigía de las bases | Incluido | USD 0 · unos pocos pedidos por hora a cada app; no gasta cupo de Gemini |
| **Total** | | **USD 0 / mes** |

Pasar a la capa paga de Gemini: activar facturación en Google Cloud y poner `GEMINI_CAPA=paga` en los secrets. Nada más cambia.

## Librerías

| Librería | Versión | Dónde | Control |
|---|---|---|---|
| Tailwind CSS (browser) | 4.3.4 | **Alojada** en `web/vendor/tailwind-browser-4.3.4/` (Fase 4D) | SRI en `web/index.html` + `scripts/verificar-librerias.sh` |
| supabase-js | 2.118.0 | **Alojada** en `web/vendor/supabase-js-2.118.0/` (Fase 4D) | SRI en `web/index.html` + `scripts/verificar-librerias.sh` |
| pdf.js (Mozilla, Apache-2.0) | 6.5.438 | **Alojada** en `web/vendor/pdfjs-6.5.438/` | `scripts/verificar-librerias.sh` la compara byte por byte con el paquete oficial de npm en cada publicación |
| three.js (MIT) | 0.187.0 | **Alojada** en `web/vendor/three-0.187.0/` (Fase 9A, planeta) | `scripts/verificar-librerias.sh` la compara byte por byte con el paquete oficial de npm en cada publicación |

App de Android (Fase 4A), con versión fija en `app/package.json` y `package-lock.json` (con hash de integridad de npm):

| Librería | Versión | Para qué |
|---|---|---|
| Capacitor (core, android, cli) | 8.7.1 | Envuelve la web en la app. No se carga en la web: el puente lo inyecta Android |
| @capacitor/local-notifications | 8.3.1 | Alarmas y notificaciones del celular |
| AndroidX Biometric (Google) | 1.1.0 | Huella / PIN |
| Vosk (Alpha Cephei, Apache-2.0) | 0.3.75 | Palabra "Jarvis" dentro del celular (Fase 4B) |
| JNA | 5.18.1 | La necesita Vosk para su parte nativa |
| Modelo vosk-model-small-es-0.42 | fijo por huella | Modelo chico de voz en español, se baja al compilar |

Pruebas (solo en GitHub, nunca van en la web ni en la app), con versión fija en `pruebas-web/package-lock.json`:

| Librería | Versión | Para qué |
|---|---|---|
| Playwright (Microsoft) | 1.63.0 | Abrir la web en Chromium y probarla |

pdf.js se aloja en la web porque su *worker* no admite SRI desde un CDN. Se abre con `isEvalSupported: false` y solo se descarga al cargar un documento.

Para actualizarla: cambiar la versión en `scripts/verificar-librerias.sh` y en `web/js/lector-cronograma.js`, copiar los archivos de `build/` y `LICENSE` del paquete nuevo a `web/vendor/pdfjs-<versión>/`, y correr el script.

three.js (Fase 9A) sigue el mismo camino que pdf.js: se carga con `import()` solo después de entrar, y lo controla el script. Para actualizarla, hay que hacer cuatro cosas:
1. Cambiar la versión en `scripts/verificar-librerias.sh` y en `RUTA_THREE` de `web/js/planeta.js`.
2. Copiar `build/three.module.js`, `build/three.core.js` y `LICENSE` del paquete nuevo a `web/vendor/three-<versión>/`.
3. Correr el script.
4. Probar el planeta con `npm test` en `pruebas-web`.

## Actualizar una librería alojada

Desde la Fase 4D todas las librerías de la web viven en `web/vendor/` (así la app abre sin internet y la CSP solo acepta scripts propios). Tienen versión fija y hash SRI. Para actualizar, por ejemplo, supabase-js:

1. Elegir una versión con al menos 2 semanas de publicada.
2. Copiar `dist/umd/supabase.js` y `LICENSE` del paquete oficial de npm a `web/vendor/supabase-js-<versión>/`.
3. Calcular el SRI: `openssl dgst -sha384 -binary web/vendor/supabase-js-<versión>/supabase.js | openssl base64 -A`.
4. Cambiar la ruta y el `integrity` en `web/index.html`, la ruta en `web/sw.js` (y subir su versión), la versión en `scripts/verificar-librerias.sh` y en `supabase/functions/_compartido/seguridad.ts`.
5. Correr `bash scripts/verificar-librerias.sh`: compara byte por byte con npm.

## Desarrollo local (opcional)

```bash
# Pruebas del backend (no necesita instalar nada más que Node)
npx deno@2.9.6 test --allow-env --allow-net=127.0.0.1 --allow-read supabase/functions/_pruebas
# Buscar secretos antes de subir (o instalarlo como hook)
bash scripts/buscar-secretos.sh
cp scripts/buscar-secretos.sh .git/hooks/pre-commit
```

## Problemas frecuentes

| Síntoma | Causa probable |
|---|---|
| "el servidor no reconoce esta dirección" | `ALLOWED_ORIGINS` mal escrito: tiene que ser exactamente `https://jorgematiasmaldonado-lab.github.io` |
| "falta registrar al dueño" | No se hizo el paso 6 |
| "el modelo … no existe" | `LLM_MODELO` con un ID que no está en AI Studio |
| "se agotó el cupo gratuito" | Límite de Gemini; esperar o bajar el uso |
| No llega el código por email | Revisar spam; el correo integrado de Supabase permite pocos envíos por hora |
| "Falta configurar la conexión con Supabase" | Faltan las Variables del paso 5 o no corrió *Publicar web* |
| El micrófono no funciona | Permiso del navegador; en iPhone el reconocimiento de voz del navegador es limitado |
| Telegram no responde | ¿Está cargado `TELEGRAM_BOT_TOKEN`? ¿Tocaste **Vincular** después de cargarlo (eso registra el webhook)? |
| "Google no entregó un permiso permanente" | Quitá el acceso de J.A.R.V.I.S. en myaccount.google.com/permissions y volvé a conectar |
| El permiso de Google se pierde cada 7 días | La app de Google quedó en modo *Prueba*: publicala (*En producción*) y volvé a conectar |
| No llegan los avisos | Telegram vinculado y `Actions → Backend` en verde (el paso *Configurar el reloj* tiene que haber corrido) |
