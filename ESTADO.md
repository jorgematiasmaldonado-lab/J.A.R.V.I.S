# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 29/11/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**50 %** · **Fase 2.5 — Cerebro: terminada, desplegada y con estilo nuevo.** Próxima: Fase 3.

## Último trabajo hecho
- Cerebro con estilo HUD holográfico: líneas finas, esfera de alambre, anillos graduados y barrido de radar.
- Más definición: el dibujo usa la densidad real de la pantalla, hasta tres veces en celulares.
- Pantalla Cerebro: visualización en vivo de cómo piensa Jarvis, con datos reales y solo de lectura.
- El servidor emite trazas con solo metadatos: funciones, cantidades y tiempos, nunca el contenido.
- Mapa de memoria con los vectores reales de los recuerdos, calculado en el navegador.
- Repetición de las últimas consultas, incluidas las de Telegram.

## Pendientes
- [x] Aprobar el despliegue del backend (trazas del Cerebro).
- [ ] Probar la pantalla Cerebro en el celular y en la compu.
- [ ] Confirmar que la verificación en dos pasos de Telegram esté activa.

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. Se resuelve con Porcupine en la Fase 4.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- **Fase 3:** estado de proyectos con GitHub y ESTADO.md, documentos (empezando por el cronograma de licencias), búsqueda web, noticias, Drive y contactos.
