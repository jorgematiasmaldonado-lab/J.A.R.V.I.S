# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 06/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**97 %** · **Fase 6A — Guardián.** El barrido real ya está programado. Falta aprobar el despliegue, cargar sus apps y hacer la prueba de fuego.

## Último trabajo hecho
- Jarvis ahora revisa sus apps cada 15 minutos: si responden, si tardan, si cambiaron o si cargan un script de un sitio nuevo.
- Le avisa por Telegram con qué pasa y qué hacer. Lo grave a cualquier hora, lo leve de 8 a 22.
- Si la app tiene su repositorio y usted publicó hace poco, el cambio se acepta solo.
- La pantalla Guardián muestra el estado real, la tarjeta de alerta y los botones Aprobar esta versión y Revisar.
- Se le puede preguntar a Jarvis cómo están sus apps. Gemini solo ve las categorías, nunca los nombres.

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
- [x] Fase 5 · Blindaje: meter la clave de cifrado de nombres dentro de la copia cifrada.
- [x] Aprobar los despliegues de la Fase 5: backend, web y app.
- [x] En Google Cloud, agregar el permiso drive.file. Después, en Ajustes, tocar Dar permisos.
- [x] Correr la copia a mano y ver que aparezca en la carpeta Jarvis Copias de Drive.
- [ ] Fase 5 · Blindaje: simulacro de restauración en un proyecto de prueba (docs/RECUPERACION.md).
- [x] Fase 5 · Blindaje: instructivo de qué hacer si se pierde Supabase o GitHub.
- [x] Fase 5 · Blindaje: fijar las acciones de GitHub por versión exacta y hacer que las sesiones venzan solas.
- [x] Fase 6 · Guardián: plan para que Jarvis vigile las demás apps de JMM y avise ante amenazas.
- [x] Fase 6A-1: pestaña Guardián y carga de apps.
- [ ] Aprobar los despliegues de la Fase 6A-1: backend, web y app.
- [ ] Cargar sus apps en Guardián, con su dirección https.
- [x] Fase 6A-2: barrido cada 15 minutos, avisos por Telegram y botón Aprobar esta versión.
- [ ] Aprobar los despliegues de la Fase 6A-2: backend, web y app.
- [ ] Cargar el repositorio de GitHub de cada app, para que sus publicaciones se acepten solas.
- [ ] Prueba de fuego: cargar una dirección que no existe y ver que llegue el aviso a Telegram.

## Problemas conocidos
- Guardián: si una app usa contenido que cambia en cada visita, va a marcar cambios seguidos. En ese caso conviene ponerla en pausa y avisarle a Claude Code.
- Las copias de GitHub duran 90 días. Las de Drive no se borran solas: conviene limpiarlas a mano una vez por año.
- No se pudo confirmar qué cuenta como actividad para que Supabase gratuito no pause el proyecto. Si se pausa, se reactiva desde el panel.
- En Chrome de Android el modo manos libres se corta y reinicia. En la app pasa lo mismo hasta la Fase 4B, que trae la palabra "Jarvis" con Vosk.
- Jarvis solo ve los contactos guardados en Google: los guardados en el teléfono o la SIM no aparecen.
- A veces Gemini gratuito responde error 503 por saturación: se resuelve reintentando en un minuto.
- En la app, conectar Google abre el navegador: al terminar hay que volver a la app.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- El plan completo de lo que falta está en docs/PLAN-FASES.md.
- Aprobar los despliegues, cargar sus apps con su repositorio y hacer la prueba de fuego.
- Después, la **Fase 4B:** la palabra "Jarvis" con Vosk.
- Cerrar la Fase 5 con el simulacro de restauración, cuando tenga una hora libre.
- **Fase 4B:** la palabra "Jarvis" con Vosk. Después, los contactos del celular.
- Luego: vigía del código, llamadas, vigía de las bases, modo sin conexión y agentes.
