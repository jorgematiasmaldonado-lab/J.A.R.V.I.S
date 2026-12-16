# Plan · Planeta holográfico en la interfaz (pendiente)

Autor: Maldonado Jorge Matias

> Estado: **pendiente de decisión.** Hay maquetas y videos. No se programa nada hasta que el dueño elija la opción del Guardián y apruebe el plan.

## Qué se decidió
- Se mantiene la interfaz actual. Se **agrega** un planeta Tierra holográfico, sin cambiar lo demás.
- **Chat:** el planeta va **de fondo**, girando, con arcos que salen desde Córdoba.
- **Alerta:** cuando el Guardián detecta un ataque, el planeta se pone **rojo** en toda la app y muestra arcos de ataque hacia Córdoba.
- **Rostro:** descartado. Ni humano ni robótico.
- **Librería:** se usará **three.js** (aprobado por el dueño). Versión fija, alojada en `web/vendor`, con SRI.

## Qué falta decidir
- **Guardián:** opción 1 o opción 2.
  - Opción 1 · **Núcleo:** el planeta reemplaza el centro del radar y las apps giran a su alrededor. Recomendada: se lee mejor en el celular.
  - Opción 2 · **Fondo:** un globo grande y tenue detrás de todo el radar. Más envolvente, pero más cargado.

## Material para mirar
- Videos (grabación de pantalla del celular, con datos de prueba):
  - `docs/planeta/video/chat.mp4`: Chat, pregunta, alerta y planeta en rojo.
  - `docs/planeta/video/guardian-opcion1.mp4`: Chat, Guardián con el planeta en el núcleo, Revisar, alerta y vuelta al Chat.
  - `docs/planeta/video/guardian-opcion2.mp4`: lo mismo con el planeta de fondo.
- Imágenes: `docs/planeta/imagenes/`.
- Prototipo del planeta (el mismo código de los videos): `docs/planeta/prototipo/globo.js`.

## Plan técnico propuesto (a confirmar)
1. **Librería:** sumar `three.module.js` y `three.core.js` de three.js 0.187.0 en `web/vendor`, con SRI, y agregarlos al service worker. Pesan unos 700 KB.
2. **Texturas:** máscara de continentes y luces de ciudades, de los ejemplos oficiales de three.js, alojadas en la app. Unos 1,2 MB, o menos si se reducen.
3. **Módulo nuevo** `web/js/planeta.js`: crea el planeta, lo dibuja y cambia a rojo con un solo llamado.
4. **Chat:** planeta de fondo, detrás de los mensajes, sin tapar nada ni recibir toques.
5. **Guardián:** la opción elegida, sin cambiar el radar, la consola ni los botones.
6. **Señal de alerta:** sale del estado real del Guardián (alguna app en «alerta»), no de un mensaje del chat.
7. **Batería:** el planeta se pausa cuando la pestaña no está a la vista o la app está en segundo plano. Menos puntos en el celular. Si el equipo no tiene WebGL, no se muestra y la app sigue igual.
8. **Pruebas:** la app funciona igual sin el planeta. La alerta lo pone rojo. Se pausa al cambiar de pestaña.

## Costos
- Sin costo: three.js y las texturas son gratis. No usa servicios externos.
- Peso de la app: unos 2 MB más. Se descargan una vez y quedan guardados.

## Tiempo
- Una sesión para Chat + Guardián + pruebas. Después, aprobar web y app de Android.
