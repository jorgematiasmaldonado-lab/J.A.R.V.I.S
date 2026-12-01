# ESTADO · J.A.R.V.I.S.

> Archivo que leen Jarvis y Claude Code para saber cómo va el proyecto.
> Lo actualiza Claude Code al final de cada sesión de trabajo (ver `CLAUDE.md`).

**Autor:** Maldonado Jorge Matias
**Última actualización:** 01/12/2026

## Descripción
Asistente personal con IA (voz y texto) al estilo de Jarvis: un cerebro en Supabase (Edge Functions + Gemini) y varios canales (web/PWA y Telegram; luego app Android), con seguridad, memoria y seudonimización de datos personales.

## Avance
**82 %** · **Fase 3 completa.** La 3C-2, conector a Gestión de Personal ETAC, está desplegada y funcionando. Próxima: Fase 4, la app Android.

## Último trabajo hecho
- Ficha técnica de Jarvis en PDF, para cargar en DOCS: con ella se presenta ante invitados.
- Gestión de Personal ETAC publica un resumen por persona, calculado con sus propias funciones.
- Jarvis lo lee con un usuario de solo lectura: horas extras, francos, licencia anual y, si se activa, carpetas médicas y ART.
- Si el usuario de ETAC no es de solo lectura, Jarvis se niega a leer.
- Los nombres del personal se protegen antes de llegar al modelo, y el resumen matutino avisa ausencias por salud y francos por vencer.
- Google Drive y contactos funcionando.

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

## Problemas conocidos
- En Chrome de Android el modo manos libres se corta y reinicia. Se resuelve con Porcupine en la Fase 4.
- Los nombres que no estén en "Nombres protegidos" no se ocultan al modelo. Los del cronograma se agregan solos.
- Un PDF escaneado, sin texto, todavía no se puede leer: hay que exportarlo desde el archivo original.
- Los audios de Telegram todavía no se procesan, por privacidad.
- El proyecto de Supabase está en Estados Unidos. Funciona igual, con un poco más de demora.

## Próximos pasos
- **Fase 4:** app Android con Capacitor y palabra de activación, atención de llamadas y modo sin conexión.
- Más adelante: conectar otras apps (Registro de Personal en Operativos, Guardias Nocturnas), leer escaneos y archivos de Word.
