# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 06/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**91 %** · **Fase 5 — Blindaje.** La Fase 4S quedó terminada y probada. Falta confirmar el plan de la Fase 5.

## Último trabajo hecho
- Se activó la verificación en dos pasos en Gmail, GitHub, Supabase y Telegram.
- El botón de pánico se probó y funcionó. Telegram se reactivó.
- Se instaló la APK nueva con la estética.
- La primera copia de seguridad cifrada se hizo el 6 de diciembre. Desde ahora corre sola cada domingo.
- Si la copia no puede entrar a la base, ahora dice el motivo real, por ejemplo una contraseña equivocada.
- Debajo del reactor aparece una onda de voz mientras Jarvis habla.
- El Cerebro suma rayos rojos, mezclados con los azules y dorados.
- El logo de JMM está en el encabezado y en la pantalla de carga.
- En Ajustes hay una tarjeta "Acerca de" con el desarrollador y su email.
- Jarvis sabe quién lo creó y para qué, sin que el nombre ni el email lleguen a Gemini.
- Hay un video que muestra el Cerebro y explica el frontend y el backend.
- Hay un video promocional para redes, en formato vertical y cuadrado, con el modo defensa.
- Las frases del promocional ahora pasan más lento: el video dura un minuto y medio.

## Pendientes
- [x] Aprobar el despliegue de la Fase 3B.
- [x] Cargar el cronograma real en DOCS y revisar la vista previa.
- [ ] Configurar el mínimo de personal por guardia en Ajustes.
- [ ] Subir ESTADO.md a los otros ocho repositorios: falta dar acceso a la app de Claude en GitHub.
- [x] Actualizar pdf.js en Gestión de Personal ETAC.
- [x] Aprobar el despliegue de la Fase 3B-2.
- [x] Aprobar el despliegue de la Fase 3C-1.
- [x] Activar las APIs de Drive y People en Google Cloud y dar los permisos nuevos.
- [x] Probar búsquedas en Drive y en contactos.
- [x] Aprobar el despliegue de la Fase 3C-2.
- [x] Crear en ETAC el usuario de solo lectura de Jarvis y cargar sus 4 secretos en Supabase.
- [x] Sincronizar ETAC como administrador y activar los datos de salud en Ajustes.
- [ ] Cargar la ficha técnica en DOCS y probar "presentate ante mi invitado".
- [x] Cargar el reglamento interno y probar preguntas con citas.
- [ ] Probar la pantalla Cerebro en el celular y en la compu.
- [x] Confirmar que la verificación en dos pasos de Telegram esté activa.
- [x] Aprobar el despliegue del backend y la publicación de la app de Android.
- [x] Instalar JARVIS.apk en el celular y probar voz, avisos, huella y WhatsApp.
- [x] En HyperOS: batería sin restricciones e inicio automático para Jarvis.
- [x] Decidir el orden: solidez, después 4B y después contactos del celular.
- [x] Aprobar los despliegues de la Fase 4S: backend, web y app.
- [x] Crear las llaves de la copia en la PC y guardar la privada con su frase.
- [x] Crear el entorno "copias" en GitHub, cargar sus secretos y hacer la primera copia.
- [x] Probar el botón de pánico y después reactivar Telegram.
- [ ] Leer los contactos del celular en la app, además de los de Google.
- [ ] Actualizar la ficha técnica con la Fase 4A.
- [x] Aprobar los despliegues de los retoques de estética: backend, web y app.
- [ ] Preguntarle a Jarvis "¿quién te creó?" y ver la onda de voz en el celular.
- [ ] Publicar el video promocional en Instagram, WhatsApp y Facebook.
- [x] Activar la verificación en dos pasos en Gmail, GitHub y Supabase, con app autenticadora, y guardar los códigos de recuperación fuera del celular.
- [ ] Una vez por mes: bajar la última copia cifrada y el ZIP del repositorio a un pendrive y a un segundo lugar.
- [ ] Fase 5 · Blindaje: meter la clave de cifrado de nombres dentro de la copia cifrada.
- [ ] Fase 5 · Blindaje: simulacro de restauración en un proyecto de prueba.
- [ ] Fase 5 · Blindaje: instructivo de qué hacer si se pierde Supabase o GitHub.
- [ ] Fase 5 · Blindaje: fijar las acciones de GitHub por versión exacta y hacer que las sesiones venzan solas.
- [ ] Fase 6 · Guardián: plan para que Jarvis vigile las demás apps de JMM y avise ante amenazas.

## Problemas conocidos
- La copia semanal no incluye la clave que cifra los nombres: si se perdiera Supabase entero, esos datos no se podrían leer. Se resuelve en la Fase 5.
- Las copias solo quedan guardadas en GitHub, por 90 días: hay que bajarlas una vez por mes.
- En Chrome de Android el modo manos libres se corta y reinicia. En la app pasa lo mismo hasta la Fase 4B, que trae la palabra "Jarvis" con Vosk.
- Jarvis solo ve los contactos guardados en Google: los guardados en el teléfono o la SIM no aparecen.
- A veces Gemini gratuito responde error 503 por saturación: se resuelve reintentando en un minuto.
- En la app, conectar Google abre el navegador: al terminar hay que volver a la app.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- El plan completo de lo que falta está en `docs/PLAN-FASES.md`.
- El paso 0 está completo: copia, verificación en dos pasos, Telegram, botón de pánico y APK nueva.
- **Fase 5 · Blindaje:** que Jarvis se pueda reconstruir entero si se pierde Supabase o GitHub.
- **Fase 6A · Vigía externo:** vigilar sus apps desde afuera y avisar si algo cambia o se cae.
- **Fase 4B:** la palabra "Jarvis" con Vosk. Después, los contactos del celular.
- Luego: vigía del código, llamadas, vigía de las bases, modo sin conexión y agentes.
