# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 04/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**88 %** · **Fase 4A — App de Android.** Terminada y probada en el celular: todo funciona.

## Último trabajo hecho
- La app de Android quedó publicada en GitHub y se instaló en el Redmi Note 14 Pro.
- Se probaron voz, avisos, huella y WhatsApp en el celular: todo funciona.
- Se corrigió el enlace de descarga que daba error 404.
- La firma de la app se creó sola y quedó guardada en Supabase.
- Jarvis ahora avisa con claridad cuando falta habilitar una API de Google, en vez de pedir reconectar.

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
- [ ] Confirmar que la verificación en dos pasos de Telegram esté activa.
- [x] Aprobar el despliegue del backend y la publicación de la app de Android.
- [x] Instalar JARVIS.apk en el celular y probar voz, avisos, huella y WhatsApp.
- [x] En HyperOS: batería sin restricciones e inicio automático para Jarvis.
- [ ] Decidir si la app lee los contactos del celular, además de los de Google.
- [ ] Actualizar la ficha técnica con la Fase 4A.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. En la app pasa lo mismo hasta la Fase 4B, que trae la palabra "Jarvis" con Vosk.
- Jarvis solo ve los contactos guardados en Google: los guardados en el teléfono o la SIM no aparecen.
- A veces Gemini gratuito responde error 503 por saturación: se resuelve reintentando en un minuto.
- En la app, conectar Google abre el navegador: al terminar hay que volver a la app.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- Decidir el orden: mini-fase de solidez (copias de seguridad, vigilancia diaria) o pasar directo a la 4B.
- **Fase 4B:** APK de prueba con Vosk para ver si reconoce "Jarvis"; después, escucha con la pantalla apagada.
- **Fase 4C:** anunciar llamadas y atender o rechazar por voz.
- **Fase 4D:** modo sin conexión.
