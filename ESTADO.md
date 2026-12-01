# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 01/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**86 %** · **Fase 4A — App de Android.** El código está listo; falta aprobar la publicación e instalarla en el celular.

## Último trabajo hecho
- App de Android con Capacitor: la misma web de Jarvis, instalable en el celular.
- Notificaciones del celular para recordatorios y reuniones, aunque la app esté cerrada.
- La tarjeta Confirmar pide huella o PIN en el celular.
- WhatsApp: Jarvis arma el mensaje, usted confirma y se abre WhatsApp con el texto listo. El envío lo hace usted.
- La app se compila y se firma sola en GitHub. La firma vive guardada en Supabase, nunca en el repositorio.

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
- [ ] Aprobar el despliegue del backend y la publicación de la app de Android.
- [ ] Instalar JARVIS.apk en el celular y probar voz, avisos, huella y WhatsApp.
- [ ] En HyperOS: batería sin restricciones e inicio automático para Jarvis.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. En la app pasa lo mismo hasta la Fase 4B, que trae la palabra "Jarvis" con Vosk.
- La app todavía no se probó en un celular real: puede necesitar ajustes después de la primera instalación.
- En la app, conectar Google abre el navegador: al terminar hay que volver a la app.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- Probar la app 4A en el Redmi Note 14 Pro y corregir lo que haga falta.
- **Fase 4B:** APK de prueba con Vosk para ver si reconoce "Jarvis"; después, escucha con la pantalla apagada.
- **Fase 4C:** anunciar llamadas y atender o rechazar por voz.
- **Fase 4D:** modo sin conexión.
