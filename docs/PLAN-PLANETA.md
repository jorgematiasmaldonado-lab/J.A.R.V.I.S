# Fase 9A · Planeta holográfico en la interfaz

Autor: Maldonado Jorge Matias

> Estado: **programado.** Falta que el dueño apruebe la web y la app de Android, y lo mire en el celular.

## Qué se decidió
- Se mantiene la interfaz actual. Se **agrega** un planeta Tierra holográfico, sin cambiar lo demás.
- **Chat:** el planeta va **de fondo**, girando, con arcos que salen desde Córdoba. En el celular va abajo; en la PC, a la derecha.
- **Guardián:** opción 1, **núcleo**. El planeta ocupa el centro del radar y las apps giran a su alrededor.
- **Alerta:** se pone **rojo** con la misma cuenta que el chip «ALERTAS» del Guardián: apps, código, bases o sensores en rojo. El cambio de color dura un segundo.
- **Arcos de ataque:** son decorativos. Lo que sí es real es el texto: «⚠ ALERTA · nombre de la app».
- **Texto del Chat en calma:** «N SISTEMAS · N EN LÍNEA», y debajo «CÓRDOBA · 31°25′S 64°11′O».
- **Rostro:** descartado. Ni humano ni robótico.
- **Librería:** **three.js 0.187.0** (aprobada por el dueño), alojada en `web/vendor/three-0.187.0/`.
- **Mapa:** una sola imagen chica de 51 KB (`web/img/planeta-mapa.png`). El canal rojo marca la tierra firme y el verde, las luces de las ciudades.

## Cómo está hecho
1. **Librería:** `three.module.js`, `three.core.js` y `LICENSE`, copiados del paquete oficial de npm. `scripts/verificar-librerias.sh` los compara byte por byte en cada publicación, igual que pdf.js. No llevan SRI porque se cargan con `import()` dinámico; ese es el mismo caso que pdf.js.
2. **Mapa:** `scripts/generar-mapa-planeta.py` lo arma a partir de dos texturas públicas de la Tierra. Son de los ejemplos de three.js r170 y derivan de imágenes de la NASA, de dominio público. Las texturas originales no se suben.
3. **Módulo** `web/js/planeta.js`:
   - `iniciar()` arma el planeta del Chat.
   - `mostrar()` y `detener()` lo muestran o lo frenan.
   - `actualizar(resumen)` lo pasa a calma o alerta.
   - `dibujarNucleo()` lo dibuja dentro del canvas del Guardián.
4. **Datos de la alerta:** salen de `guardian.resumir()`, que hace la misma cuenta que los chips.
   - Con el Guardián abierto, se actualiza cada 20 segundos, junto con el radar.
   - En el Chat, cada minuto, con `guardian.resumenVigia()`.
5. **Seguridad:**
   - three.js se descarga recién después de entrar, nunca en el login.
   - No se dibuja con el celular bloqueado.
   - Los nombres se muestran con `textContent`.
   - Si el equipo no tiene WebGL, no aparece el planeta y la app queda igual que antes.
6. **Batería:**
   - Se pausa en otra pestaña, con la app en segundo plano o con la pantalla bloqueada.
   - Dibuja a lo sumo 30 cuadros por segundo.
   - En el celular usa la mitad de puntos.
   - Con «reducir movimiento» muestra una imagen fija.
7. **Sin conexión:** el service worker guarda `planeta.js` desde el principio. three.js y el mapa quedan guardados la primera vez que se usan.

## Peso
- three.js: unos 2,1 MB sin comprimir, unos 450 KB al descargar. Se baja una sola vez.
- App de Android: unos 2,2 MB más.

## Pruebas (`pruebas-web/pruebas/planeta.test.js`)
- three.js no se descarga en el login.
- Sin WebGL no aparece el planeta, no hay errores y el Guardián queda con su núcleo de siempre.
- Con WebGL por software:
  - la alerta lo pone rojo;
  - el nombre se ve como texto;
  - el núcleo del Guardián muestra el planeta;
  - se oculta y se pausa al cambiar de pestaña.

## Material
- Maquetas y videos aprobados: `docs/planeta/imagenes/` y `docs/planeta/video/`.
- Prototipo de los videos: `docs/planeta/prototipo/globo.js`. No se usa en la app.

## Costos
- USD 0. three.js y el mapa son gratis, y no usa servicios externos.
