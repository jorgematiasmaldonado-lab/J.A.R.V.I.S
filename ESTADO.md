# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 01/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**78 %** · **Fase 3C-1 — Google Drive y contactos: terminada y probada** desplegada y con los permisos dados. Próxima: Fase 3C-2, conector a Gestión de Personal ETAC.

## Último trabajo hecho
- Google Drive en solo lectura: Jarvis busca archivos, lista los recientes y lee Documentos y Hojas de cálculo.
- Contactos en solo lectura: teléfonos y emails se consultan en el momento y no se guardan.
- Los contactos con nombre y apellido se suman solos a Nombres protegidos, una vez por día.
- Ajustes muestra qué permisos de Google están dados, con un botón para dar los que faltan.
- Reglamento interno cargado y funcionando, con citas por página.

## Pendientes
- [x] Aprobar el despliegue de la Fase 3B.
- [x] Cargar el cronograma real en DOCS y revisar la vista previa.
- [ ] Configurar el mínimo de personal por guardia en Ajustes.
- [ ] Subir ESTADO.md a los otros ocho repositorios: falta dar acceso a la app de Claude en GitHub.
- [x] Actualizar pdf.js en Gestión de Personal ETAC.
- [x] Aprobar el despliegue de la Fase 3B-2.
- [x] Aprobar el despliegue de la Fase 3C-1.
- [x] Activar las APIs de Drive y People en Google Cloud y dar los permisos nuevos.
- [ ] Probar búsquedas en Drive y en contactos.
- [x] Cargar el reglamento interno y probar preguntas con citas.
- [ ] Probar la pantalla Cerebro en el celular y en la compu.
- [ ] Confirmar que la verificación en dos pasos de Telegram esté activa.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. Se resuelve con Porcupine en la Fase 4.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- **Fase 3C-2:** conector de solo lectura a Gestión de Personal ETAC, con un usuario de rol lectura para Jarvis.
- Más adelante: leer documentos escaneados y archivos de Word.
