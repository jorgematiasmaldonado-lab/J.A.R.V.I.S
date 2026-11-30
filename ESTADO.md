# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 01/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**74 %** · **Fase 3B-2 — Reglamentos y manuales: desplegada y funcionando con el reglamento real**. Próxima: Fase 3C.

## Último trabajo hecho
- Reglamentos y manuales: el PDF se lee en el dispositivo, se divide en fragmentos por página y se guarda cifrado.
- Jarvis responde lo que dicen los documentos citando el documento y la página, y si no lo encuentra, lo dice.
- La carga va por tandas: si se corta el cupo, sigue después desde donde quedó.
- Seguridad: pdf.js de Gestión de Personal ETAC actualizado a la versión 6.5.438.
- Cronograma de licencias real cargado y funcionando.

## Pendientes
- [x] Aprobar el despliegue de la Fase 3B.
- [x] Cargar el cronograma real en DOCS y revisar la vista previa.
- [ ] Configurar el mínimo de personal por guardia en Ajustes.
- [ ] Subir ESTADO.md a los otros ocho repositorios: falta dar acceso a la app de Claude en GitHub.
- [x] Actualizar pdf.js en Gestión de Personal ETAC.
- [x] Aprobar el despliegue de la Fase 3B-2.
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
- **Fase 3C:** Drive, contactos y conectores de solo lectura a las apps.
- Más adelante: leer documentos escaneados y archivos de Word.
