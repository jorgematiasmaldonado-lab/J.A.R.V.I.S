# Plan de las fases que faltan · J.A.R.V.I.S.

**Autor:** Maldonado Jorge Matias
**Armado:** 05/12/2026

> Hoja de ruta desde el 90 % hasta Jarvis completo. Cada fase se programa **una por vez**:
> al empezarla, Claude Code repasa este plan, presenta las decisiones con costo y **espera su confirmación**.
> Nada de lo que está acá cuesta dinero salvo que se indique; si algo lo requiere, se avisa antes.

## Orden recomendado

| # | Fase | Para qué | Tamaño |
|---|---|---|---|
| 0 | Tareas suyas (sin programar) ✅ | Que hoy no se pueda perder nada | 1 tarde |
| 1 | **Fase 5 · Blindaje** ✅ código listo | Que Jarvis no se pierda ni se lo roben | 1 sesión |
| 2 | **Fase 6A · Vigía externo** ✅ | Vigilar sus apps desde afuera | 1 sesión |
| 3 | **Fase 4B · Palabra "Jarvis"** ✅ | Manos libres de verdad en el celular | 2 sesiones |
| 4 | **Fase 4E · Contactos del celular** ✅ | Ver los contactos del teléfono y la SIM | 1 sesión |
| 5 | **Fase 6B · Vigía del código** ✅ código listo | Fallas y claves filtradas en sus 17 repositorios | 1 sesión |
| 6 | **Fase 4C · Llamadas** ✅ | Anunciar quién llama y atender por voz | 1 a 2 sesiones |
| 7 | **Fase 6C · Vigía de las bases** ✅ código listo (prueba desde afuera + sensor) | Tablas abiertas en Supabase y Firebase de sus apps | 2 sesiones |
| 8 | **Fase 4D · Sin conexión** ✅ código listo | Que Jarvis siga útil sin internet | 1 sesión |
| 8b | **Fase 8 · Internet y automatización** ✅ código listo | Wikipedia, dólar, leer páginas y revisión semanal de repositorios | 1 sesión |
| 9 | **Fase 7 · Agentes** ✅ código listo | Analista (incidentes con gravedad y explicación) y Respuesta (pasos y medidas con Confirmar) | 1 sesión |

El orden se puede cambiar. Se puso primero la seguridad porque protege todo lo demás.

---

## Paso 0 · Tareas suyas (antes de programar nada)

1. **Copia de seguridad:** crear las llaves en la PC, guardar la llave privada y su frase en un pendrive y en el gestor de contraseñas, crear el entorno `copias` en GitHub y hacer la primera copia. Instrucciones en el README, "Configurar la copia".
2. **Verificación en dos pasos** en Gmail, GitHub y Supabase, con app autenticadora o llave de acceso (no por SMS). Guardar los códigos de recuperación impresos o en el pendrive.
3. **Telegram:** confirmar que la verificación en dos pasos esté activa.
4. **Botón de pánico:** probarlo una vez y después reactivar Telegram.
5. **Despliegues pendientes:** aprobar backend, web y app de la estética, e instalar la nueva APK.

**Listo cuando:** Ajustes muestra la fecha de la primera copia y las tres cuentas piden el segundo paso.

---

## Fase 5 · Blindaje

> **Hecho (06/12/2026):** sesiones de 7 días, copia en Drive, claves de Vault en la copia, límite en Telegram, acciones fijadas e instructivo `docs/RECUPERACION.md`. Falta el simulacro.

**Objetivo:** que, si se pierde Supabase o GitHub, Jarvis se pueda reconstruir completo; y cerrar los riesgos chicos que quedaron anotados en `SEGURIDAD.md`.

**Qué se hace:**
1. **Clave de datos dentro de la copia.** La clave que cifra los nombres y los documentos viaja dentro de la copia cifrada, que solo se abre con su llave privada. Así una restauración recupera todo.
2. **Simulacro de restauración.** Un proyecto de Supabase de prueba, gratuito, donde se restaura la última copia y se verifica que todo se lee. Se borra al terminar.
3. **Instructivo de desastre:** `docs/RECUPERACION.md`, paso a paso para "se perdió Supabase" y "se perdió GitHub", con la lista de secretos a regenerar. Solo los nombres, nunca los valores.
4. **Acciones de GitHub fijadas por versión exacta**, para que nadie pueda cambiar lo que usan los despliegues.
5. **Sesiones con vencimiento:** la sesión vence sola después de un tiempo y pide de nuevo el doble factor.
6. **Límite por remitente en Telegram**, para que un desconocido no llene la auditoría.
7. **Pausa de Supabase gratuito:** confirmar si el reloj alcanza para que el proyecto no se pause; si no, sumar un aviso.

**Decisiones que va a tener que tomar:**
- Cada cuánto vence la sesión. Propuesta: 7 días en el celular y 12 horas en la compu.
- Si quiere un espejo automático del código fuera de GitHub, por ejemplo GitLab, gratis. Es un servicio más; por defecto, no.

**Lo que hace usted:** crear el proyecto de prueba en Supabase y correr la restauración con su llave privada. Claude Code nunca la ve.

**Listo cuando:** el simulacro restaura todo y los nombres cifrados se leen bien.

---

## Fase 6A · Vigía externo

**Estado:** 6A-1 y 6A-2 programadas. Falta la prueba de fuego con una dirección que no existe.

- **6A-1 (hecha):** tabla `vigia_sitios`, alta y baja de apps validada por el servidor y pantalla Guardián con Jarvis al centro y las apps en órbita. Mientras no haya barrido, se ven en gris: "esperando barrido".
- **6A-2 (hecha):** barrido cada 15 minutos, avisos por Telegram (graves siempre, leves de 8 a 22), cambios aceptados solos si hubo publicación en GitHub, botón "Aprobar esta versión", "Revisar ahora" y la herramienta `estado_guardian`. Sin revisión de certificados, por decisión.

**Objetivo:** que Jarvis mire sus apps desde afuera, como cualquier visitante, y le avise si algo anda mal. No necesita ninguna clave de las apps.

**Qué vigila, en cada app publicada:**
- Si está en línea o caída, y cuánto tarda en responder.
- Si la página cambió sin que usted publicara nada: un script extraño o un cambio visible. Se compara con una "huella" de la versión buena.
- Cuántos días faltan para que venza el certificado de seguridad.
- Si tiene las protecciones básicas del navegador: cabeceras de seguridad y HTTPS obligatorio.

**Cómo funciona:**
- Una tabla nueva `vigia_sitios` con la lista de apps: nombre, categoría y dirección, sin datos de clientes. Con protección y verificada como el resto.
- El reloj de Jarvis las revisa cada 15 minutos. Si algo falla dos veces seguidas, avisa por Telegram con **qué pasa y qué hacer**.
- Pantalla nueva **"Guardián"**, en una pestaña propia: los sistemas como nodos, en verde, amarillo o rojo, igual que en el video.
- Herramienta nueva de lectura, `estado_guardian`: "Jarvis, ¿cómo están mis apps?".
- Sin Gemini: la detección es con reglas fijas, así que no gasta cupo.

**Decisiones que va a tener que tomar:**
- Qué apps entran y con qué dirección. Las carga usted en Ajustes, no se suben al repositorio.
- Cada cuánto revisar. Propuesta: 15 minutos.
- Cuándo aprobar un cambio de la página como "nueva versión buena": un botón en Guardián.

**Listo cuando:** apagar a propósito una app de prueba genera el aviso en Telegram y el nodo se pone rojo.

---

## Fase 4B · Palabra "Jarvis" (Vosk)

**Estado:** terminada. La 4B-2 funciona: con la pantalla apagada, al decir «Jarvis» se abre y responde. 4B-1: Resultado: 10 de 10 en casa, 10 de 10 en el auto y cero falsas alarmas en 15 minutos con la tele. Gastó 4 % de batería con la pantalla encendida.

**4B-2, decisiones tomadas:**
- Con el celular bloqueado responde solo lo general: hora, clima, noticias y crear recordatorios. Para agenda, tareas, personal, documentos, memoria o WhatsApp pide desbloquear.
- La vista bloqueada es mínima: sin historial, memoria, documentos ni Ajustes. Las acciones sensibles piden huella.
- Escucha con horario, de 7 a 23 por defecto, cambiable en Ajustes.

**Objetivo:** que el celular escuche "Jarvis" sin cortarse, también con la pantalla apagada, sin mandar audio a internet.

**Qué se hace:**
1. **APK de prueba** con Vosk, reconocimiento de voz que funciona dentro del celular, y su modelo chico en español. Solo para medir si reconoce bien "Jarvis" con su voz y con ruido.
2. Si la prueba anda: **servicio de escucha** de Android con aviso fijo en la barra, que funciona con la pantalla apagada.
3. Al oír "Jarvis", se abre la app y empieza a escuchar la pregunta con el reconocimiento de siempre.

**Decisiones que va a tener que tomar:**
- **Sumar la librería Vosk:** es oficial, de código abierto y gratuita, pero es nueva, así que se le pide permiso con la versión exacta.
- La APK crece unos 50 MB por el modelo de voz.
- Consumo de batería: se mide en la prueba, antes de decidir si queda siempre encendida o solo en horarios.

**Lo que hace usted:** instalar la APK de prueba y decir "Jarvis" en distintas situaciones: casa, auto, con la tele prendida.

**Listo cuando:** reconoce 9 de cada 10 veces y no se activa sola más de una vez por día.

---

## Fase 4E · Contactos del celular

**Objetivo:** que Jarvis vea también los contactos guardados en el teléfono y en la SIM, no solo los de Google.

**Qué se hace:**
- Permiso de contactos en la app. Se pide una sola vez y se puede quitar.
- Los contactos **no se suben** a Supabase: se buscan dentro del celular cuando hace falta.
- A Gemini llega solo el código, por ejemplo `[PERSONA_4]`, nunca el nombre ni el número.
- Se integra con WhatsApp: "mandale a Juan que llego tarde" sigue pasando por *Confirmar*.

**Estado:** terminada. Encontró un contacto que está solo en la SIM.

**Cómo llegan al servidor sin subirse:** la app busca dentro del celular los contactos cuyo nombre aparece en el mensaje o en la charla reciente, y manda solo esos (máximo 10) junto con la pregunta. El servidor los usa en esa consulta y no los guarda. Con el celular bloqueado no se mandan.

**Decisiones tomadas:**
- Mezclados con los de Google: una sola búsqueda, sin repetidos, marcando de dónde viene cada uno.
- De cada contacto se manda solo el nombre y los teléfonos (sin emails).
- Solo en la app: Telegram y la web de la compu siguen con los de Google.

**Listo cuando:** Jarvis encuentra un contacto que solo está en la SIM.

---

## Fase 6B · Vigía del código

> **Programada (07/12/2026).** Falta que usted active lo de GitHub (README, "Activar el vigía") y la prueba de fuego con una clave falsa.

**Objetivo:** enterarse si alguno de sus 17 repositorios tiene una librería con falla conocida, una clave subida por error o código riesgoso.

**Situación:** 16 repositorios son públicos y 1 es privado (bomberos de Bialet Massé). En los públicos, GitHub revisa librerías, claves y código gratis. En el privado, solo las librerías son gratis.

**Qué se hace:**
- Usted activa lo gratuito en GitHub con una guía: avisos de librerías en todos, y análisis de código (CodeQL) en los 16 públicos.
- Usted suma al token de solo lectura de Jarvis tres permisos de lectura: avisos de librerías, de claves y de código.
- Para el repositorio privado, un trabajo diario en GitHub Actions corre el mismo revisor de claves que usa Jarvis. Sin librerías nuevas.
- Jarvis revisa los avisos cada hora y guarda un resumen por repositorio en una tabla nueva protegida. Nunca guarda ni muestra la clave filtrada.
- Clave expuesta o falla crítica: aviso por Telegram en el momento, con qué hacer. Lo demás, en el resumen de las 8.
- La pantalla Guardián muestra un indicador de código por app. Por voz, a Gemini le llegan solo categorías y cantidades.

**Decisiones tomadas:**
- Revisión cada hora, más el resumen diario de las 8.
- CodeQL activado en los 16 repositorios públicos.
- GitHub no abre propuestas de arreglo solo: Jarvis avisa y usted decide con Claude Code.

**Listo cuando:** una clave falsa subida a propósito a un repositorio de prueba genera el aviso en Telegram.

---

## Fase 4C · Llamadas

**Objetivo:** que Jarvis anuncie quién llama y que usted pueda atender o rechazar con la voz.

**Qué se hace:**
- Permisos de Android para ver llamadas entrantes y atender o cortar.
- Anuncio por voz: "Señor, lo llama [nombre]", buscado en sus contactos dentro del celular.
- "Atender" o "rechazar" por voz, con la palabra "Jarvis" de la Fase 4B.
- Nada de esto pasa por Gemini: se resuelve en el celular.

**Decisiones que va a tener que tomar:**
- Si se anuncia siempre o solo con auriculares o en el auto.
- Android pide permisos delicados para esto; Google Play los restringe, pero como la APK se instala por fuera de la tienda no hay problema.

**Listo cuando:** una llamada de prueba se anuncia y se atiende diciendo "atender".

**Decidido (08/12/2026):** anuncia solo con auriculares o auto, con opción de «siempre»; mientras suena alcanza con decir «atender» o «rechazar», sin «Jarvis»; rechazar sin mensaje. Si Android no deja cortar, silencia el timbre.

---

## Fase 6C · Vigía de las bases

**Objetivo:** detectar intentos de intrusión dentro de las apps que usan Supabase (9) y Firebase (1).

> **Parte 1 programada (09/12/2026) · opción C, prueba desde afuera.** Cada hora Jarvis entra a cada base como un desconocido, con la clave pública de la página y sin sesión, y solo cuenta filas. Aviso por Telegram si una tabla con filas queda abierta o si la página publica una clave de servicio. Cubre las 10 apps sin pedirle nada. Los intentos fallidos, usuarios nuevos y picos (opción A, el sensor) quedan para la parte 2, con usted en la PC.

> **Parte 2 programada (09/12/2026) · sensor.** Función en cada base de Supabase que devuelve solo cantidades: tablas sin RLS, políticas y funciones abiertas, usuarios nuevos y que entraron. Alerta por tabla sin RLS o por usuario nuevo en apps sin registro abierto. **No cubre:** intentos fallidos (Supabase no deja contarlos desde la base) ni Firebase (requiere el plan pago Blaze).

**Qué vigila:**
- Tablas que quedaron **sin protección**, es decir, legibles para cualquiera.
- Muchos intentos fallidos de entrar en poco tiempo.
- Usuarios nuevos que no deberían existir, en apps donde nadie se registra solo.
- Picos raros de lecturas o de errores.

**Cómo se conecta. Es la decisión más importante del plan:**
- **Opción A, recomendada:** un pequeño **sensor** dentro de cada app, una función que calcula solo cantidades (intentos fallidos, usuarios nuevos, tablas sin protección) y se las pasa a Jarvis firmadas. Jarvis nunca tiene acceso a los datos de la app.
- **Opción B:** una llave de administración de Supabase. Es más rápida de armar, pero esa llave permite hacer de todo en todos los proyectos. No se recomienda.

**Reglas:**
- A Jarvis y a Gemini solo llegan cantidades y nombres de sistemas. Nunca correos, IPs ni datos de clientes.
- Las medidas, como cerrar registros o cambiar una clave, se le **proponen** con *Confirmar*. Jarvis nunca las ejecuta solo.

**Antes de empezar:** confirmar que sus acuerdos con cada cliente permiten monitorear el sistema. En general, el soporte lo cubre.

**Listo cuando:** diez intentos fallidos a propósito en una app de prueba generan el aviso.

---

## Fase 4D · Sin conexión

**Objetivo:** que Jarvis no quede mudo sin internet.

**Qué se hace:**
- La app abre y muestra la última pantalla Hoy guardada.
- Los mensajes que escriba sin señal quedan en cola. Al volver la conexión Jarvis pregunta antes de enviarlos (decisión del dueño).
- Lo guardado vence a las 48 horas y se borra al cerrar sesión o con el pánico.
- Respuestas locales simples: hora, fecha, próximos recordatorios ya descargados.
- Aviso claro de "sin conexión" en el reactor.

**Límite honesto:** sin internet no hay Gemini, así que no hay conversación libre.

**Listo cuando:** en modo avión la app abre, responde la hora y envía la cola al volver.

---

## Fase 7 · Agentes de ciberseguridad ✅ código listo

Cuando las Fases 6A, 6B y 6C estén andando, el Vigía se convierte en el primero de un equipo:
- **VIGÍA:** detecta. Es lo que arman las Fases 6.
- **ANALISTA:** junta las señales y le explica la amenaza en palabras simples, con datos seudonimizados.
- **RESPUESTA:** le propone medidas concretas, siempre con *Confirmar*.

Decisiones del dueño (17/12/2026):
1. El Analista escribe por Telegram solo si en una misma app se juntan 2 o más tipos de señal, o si la gravedad llega a 90. Los vigías mantienen sus avisos.
2. Las explicaciones las hace Gemini gratuito, seudonimizado, con un tope de 10 por día. Sin cupo, las arman las reglas.
3. No se crean issues en GitHub: el token sigue siendo de solo lectura.

Cómo quedó:
- **7A · Analista** (`_compartido/analista.ts`, tabla `incidentes`): corre en `jarvis-cron` después de cada barrido del Guardián; herramienta `estado_incidentes`; línea «Incidentes» en la revisión diaria.
- **7B · Respuesta** (`_compartido/respuesta.ts`): manuales fijos por tipo y catálogo cerrado de medidas (cerrar sesiones, aprobar versión, silenciar 24 h). Las ejecuta solo el ejecutor `medida_incidente` de `confirmaciones.ts` al tocar Confirmar. Herramienta sensible `proponer_medida`.
- Pruebas: `analista.test.ts` y los ataques A5 y B5 (`ataques.test.ts`); la tabla nueva pasa por `probar-ataques.sh`.
