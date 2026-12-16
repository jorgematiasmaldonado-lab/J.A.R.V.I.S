# Qué hacer si se pierde Supabase o GitHub · J.A.R.V.I.S.

**Autor:** Maldonado Jorge Matias

> Instructivo de desastre. Léalo con calma antes de tocar nada.
> Acá figuran **solo los nombres** de los secretos, nunca sus valores.
> Los valores se vuelven a generar en cada servicio o se sacan de su gestor de contraseñas.

## Qué tiene usted para recuperar todo

| Pieza | Dónde está | Para qué |
|---|---|---|
| Copia cifrada (`copia-jarvis-AAAA-MM-DD.cms`) | GitHub → Actions → *Copia de seguridad* (90 días) **y** su Google Drive → carpeta **"Jarvis · Copias"** | Todos los datos de Jarvis, su usuario y las claves de Vault |
| Llave privada `jarvis-copia-PRIVADA.pem` + su frase | Pendrive y gestor de contraseñas | Abrir la copia. **Sin las dos, la copia no se abre** |
| ZIP del código | Pendrive (lo baja una vez por mes) | Si se pierde GitHub |
| Contraseñas de las cuentas y códigos de recuperación | Gestor de contraseñas / papel | Volver a entrar a Google, GitHub, Supabase y Telegram |

Desde la Fase 5, la copia trae `claves-vault.sql`, que contiene:
- **la clave de nombres y documentos**: sin ella, los nombres protegidos y los textos de los reglamentos no se pueden leer;
- **la firma de la app**: sin ella, la APK nueva no se instala encima de la anterior y hay que desinstalar.

---

## Caso 1 · Supabase pausó el proyecto (lo más probable)

El plan gratuito pausa los proyectos que pasan días sin uso.
**No se pierde nada.**

1. Entre a **supabase.com/dashboard** y abra el proyecto.
2. Toque **Restore project** y espere unos minutos.
3. Abra Jarvis y fíjese en **Ajustes → Conexiones → Salud del sistema**.

Si la base no responde, la *Copia de seguridad* del domingo falla y **GitHub le manda un email**.

---

## Caso 2 · Se perdió el proyecto de Supabase

Jarvis deja de responder en todos lados. Tiempo estimado: **1 a 2 horas**.

### A. Proyecto nuevo
1. **supabase.com/dashboard → New project**. Anote la **contraseña de la base** en su gestor.
2. **Authentication:** repita el **Paso 3** del README, **salvo el punto 1** (crear el usuario): su usuario y su verificación en dos pasos vuelven con la copia. Sí hacen falta el email con código, los registros cerrados y la verificación con app.

### B. Decirle a GitHub cuál es el proyecto nuevo
En **Settings → Environments → `produccion`**, actualice:
- **Secrets:** `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`. El `SUPABASE_ACCESS_TOKEN` sigue sirviendo si es de la misma cuenta.
- **Variables:** `SUPABASE_URL`, `SUPABASE_CLAVE_PUBLICA`, `SUPABASE_DB_CONEXION` (la del *Session pooler*, con el marcador de contraseña).

En **`copias`**, actualice `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` y `SUPABASE_DB_CONEXION`.

### C. Secrets de las funciones
En **Supabase → Edge Functions → Secrets** cargue de nuevo:
- **Obligatorios:** `ALLOWED_EMAIL`, `ALLOWED_ORIGINS`, `APP_URL`, `GEMINI_API_KEY`.
- **Telegram:** `TELEGRAM_BOT_TOKEN`.
- **Google:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **GitHub:** `GITHUB_TOKEN`.
- **ETAC:** `ETAC_SUPABASE_URL`, `ETAC_CLAVE_PUBLICA`, `ETAC_EMAIL`, `ETAC_CLAVE`.
- **Opcionales:** los que tenía cambiados, como `LLM_MODELO`, `GEMINI_CAPA` o los `LIMITE_*`.

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase solo.

### D. Crear las tablas y las funciones
GitHub → **Actions → Backend → Run workflow**, y apruébelo. Crea todo y configura el reloj.

### E. Cargar los datos
1. **Bajar la última copia:** de GitHub (Actions → Copia de seguridad → la última → *Artifacts*) o de su Drive (carpeta *Jarvis · Copias*).
2. **Abrirla en la PC** (Git Bash, en la carpeta donde está el pendrive):
   ```
   bash restaurar-copia.sh copia-jarvis-AAAA-MM-DD.cms jarvis-copia-PRIVADA.pem
   ```
   Pide la frase y deja los archivos en `copia-abierta/`.
3. **Cargarlos en el proyecto nuevo** con `psql`, en este orden. Use la conexión del *Session pooler* con su contraseña puesta. Las herramientas de PostgreSQL se instalan como dice el simulacro, más abajo.
   ```
   psql "<conexión>" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f copia-abierta/datos-auth.sql
   psql "<conexión>" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f copia-abierta/datos-public.sql
   psql "<conexión>" -v ON_ERROR_STOP=1 -f copia-abierta/claves-vault.sql
   ```
   El modo `replica` hace que la base no recalcule nada al cargar. Por eso la cadena del registro de actividad (Defensa D1) llega intacta, con sus huellas y sus anclas. Al otro día, la vigilancia la controla sola.
4. **Borre la carpeta `copia-abierta/`**: tiene sus datos y sus claves sin cifrar.

### F. Volver a conectar lo de afuera
- **Web:** Actions → **Publicar web** → Run workflow.
- **App:** Actions → **App Android** → Run workflow. Se instala encima de la anterior gracias a la firma recuperada.
- **Google:** en Google Cloud → *Credenciales*, cambie la dirección de retorno por la del proyecto nuevo. Después, en Jarvis: Ajustes → Conexiones → **Conectar**. El permiso de Google no viaja en la copia, a propósito.
- **Telegram:** Ajustes → Conexiones → **Desvincular** y **Vincular**. Así el bot apunta al proyecto nuevo.
- **Verificar:** corra `scripts/verificar-publicado.sh` y mire **Salud del sistema**.

---

## Caso 3 · Se perdió GitHub

**Jarvis sigue funcionando**, porque el cerebro está en Supabase.
- La **app del celular** y **Telegram** siguen andando.
- La **web** deja de verse, porque se publica en GitHub Pages.
- Mientras tanto, la copia semanal no corre. La vigilancia diaria le avisa a los 8 días.

1. **Recupere la cuenta**, si se puede, con los códigos de recuperación de GitHub.
2. Si no se puede: **cuenta nueva → New repository** `J.A.R.V.I.S` y suba el código del ZIP del pendrive.
3. **Environments:**
   - **`produccion`, con aprobación:** secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`; variables `SUPABASE_URL`, `SUPABASE_CLAVE_PUBLICA`, `SUPABASE_DB_CONEXION`.
   - **`copias`, sin aprobación, solo `main`:** como en el README → "Configurar la copia". `COPIA_CERTIFICADO` es su archivo `jarvis-copia-publica.pem`.
4. **Settings → Pages → Source: GitHub Actions**, y corra *Publicar web*.
5. Si la dirección de la web cambió: actualice `ALLOWED_ORIGINS` y `APP_URL` en Supabase, y la dirección de retorno de Google.
6. Si el `GITHUB_TOKEN` era de la cuenta perdida, cree uno nuevo de solo lectura y cárguelo en Supabase.

---

## Simulacro (una vez por año, o después de cambios grandes)

Sirve para comprobar que la copia realmente se puede restaurar. Se hace en un **proyecto de prueba**, sin tocar el real. El plan gratuito de Supabase permite dos proyectos.

1. **Herramientas de PostgreSQL en Windows**, una sola vez:
   - descargue el instalador de PostgreSQL para Windows desde postgresql.org (sección *Download → Windows*);
   - en los componentes, deje marcado **solo "Command Line Tools"**;
   - para usar `psql` desde Git Bash, agregue su carpeta `bin` al PATH de Windows.
2. **Proyecto de prueba:** Supabase → **New project** con un nombre como `jarvis-simulacro`. Anote su contraseña.
3. **Abrir la última copia** con `restaurar-copia.sh`, como en el caso 2, paso E.2.
4. **Cargarla en el proyecto de prueba**, con la conexión del *Session pooler* de ese proyecto:
   ```
   psql "<conexión de prueba>" -v ON_ERROR_STOP=1 -f copia-abierta/esquema.sql
   psql "<conexión de prueba>" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f copia-abierta/datos-auth.sql
   psql "<conexión de prueba>" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f copia-abierta/datos-public.sql
   psql "<conexión de prueba>" -v ON_ERROR_STOP=1 -f copia-abierta/claves-vault.sql
   ```
5. **Comparar:** pegue `scripts/simulacro-contar.sql` en el **SQL Editor** de los dos proyectos, el real y el de prueba.
   - Las cantidades tienen que coincidir. Si la copia es del domingo, el real puede tener alguna fila más.
   - Las dos **huellas** tienen que ser iguales. Eso prueba que la clave de nombres y la firma de la app son las mismas, sin mostrarlas.
6. **Limpiar:**
   - borre la carpeta `copia-abierta/`;
   - borre el proyecto de prueba en Supabase → *Settings → General → Delete project*.

Si algún paso falla, guarde el mensaje de error, **tapando contraseñas y conexiones**, y páseselo a Claude Code.
