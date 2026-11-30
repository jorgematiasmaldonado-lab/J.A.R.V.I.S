# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 30/11/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**67 %** · **Fase 3B — Cronograma de licencias: desplegada y funcionando con el cronograma real**. Próxima: Fase 3C.

## Último trabajo hecho
- Pantalla DOCS: el PDF del cronograma se lee en el celular, sin subirlo y sin pasar por Gemini.
- Vista previa editable: lo dudoso en amarillo, guardia por persona y confirmación antes de guardar.
- Versiones del cronograma, con aviso de qué cambió entre una y otra.
- Jarvis responde quién está de licencia, cuándo vuelve alguien y cuántos días le quedan, con consultas exactas.
- Nombres protegidos cifrados, con la clave en Vault. El resumen matutino avisa licencias y guardias cortas.
- ESTADO.md y CLAUDE.md en siete repositorios.

## Pendientes
- [x] Aprobar el despliegue de la Fase 3B.
- [x] Cargar el cronograma real en DOCS y revisar la vista previa.
- [ ] Configurar el mínimo de personal por guardia en Ajustes.
- [ ] Subir ESTADO.md a los otros ocho repositorios: falta dar acceso a la app de Claude en GitHub.
- [ ] Actualizar pdf.js en Gestión de Personal ETAC: la versión 3.11.174 tiene una falla de seguridad conocida.
- [ ] Probar la pantalla Cerebro en el celular y en la compu.
- [ ] Confirmar que la verificación en dos pasos de Telegram esté activa.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. Se resuelve con Porcupine en la Fase 4.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- **Fase 3B-2:** reglamentos y manuales, con respuestas que citan el documento y la página.
- **Fase 3C:** Drive, contactos y conectores de solo lectura a las apps.
