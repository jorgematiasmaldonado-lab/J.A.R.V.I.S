# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 30/11/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**58 %** · **Fase 3A — Proyectos y noticias: terminada y probada** (falta el token de GitHub y desplegar). Próxima: Fase 3B, documentos y licencias.

## Último trabajo hecho
- Jarvis lee sus proyectos en GitHub, en solo lectura, y da un informe hablado con ficha en pantalla.
- Lista de proyectos por actividad, y pedidos de programación anotados para Claude Code.
- Noticias de medios reales por RSS, gratis, con las fuentes en pantalla.
- Titulares en el resumen matutino, y temas de noticias elegibles en Ajustes.
- ESTADO.md armado con datos reales en quince repositorios; siete ya están en GitHub.
- El Cerebro muestra los servicios nuevos: GitHub y RSS.

## Pendientes
- [ ] Crear el token de GitHub de solo lectura y cargarlo en Supabase.
- [ ] Aprobar el despliegue del backend de la Fase 3A.
- [ ] Probar "¿cómo va Jarvis?" y "¿qué pasó hoy en Córdoba?".
- [x] ESTADO.md y CLAUDE.md en siete repositorios: los de ETAC y bomberos, PictoRescate, Hot Dog 369 y SR Gestoría.
- [ ] Subir ESTADO.md a los otros ocho repositorios: falta dar acceso a la app de Claude en GitHub.
- [ ] Probar la pantalla Cerebro en el celular y en la compu.
- [ ] Confirmar que la verificación en dos pasos de Telegram esté activa.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. Se resuelve con Porcupine en la Fase 4.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- **Fase 3B:** documentos, empezando por el cronograma de licencias en PDF. Hay que elegir la librería para leer PDF.
- **Fase 3C:** Drive, contactos y conectores de solo lectura a las apps.
