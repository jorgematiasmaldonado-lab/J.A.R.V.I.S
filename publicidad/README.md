# Reel publicitario de J.A.R.V.I.S.

**Autor:** Maldonado Jorge Matias

Fuente del video vertical (1080×1920, 46 s) generado cuadro por cuadro. El `.mp4` no se guarda en el repo (es pesado).

| Archivo | Qué es |
|---|---|
| `escena.html` | La animación completa; `render(t)` dibuja el instante `t` (segundos). Abrila en el navegador y probá `render(12)` en la consola. |
| `render.js` | Captura los 1380 cuadros con Playwright. |
| `audio.txt` | La banda sonora (síntesis propia, sin derechos de terceros) como expresión de ffmpeg. |

## Regenerar

Necesita Node con Playwright, ffmpeg y la imagen `jmm.png` (copiarla desde `web/img/`) junto a `escena.html`.

```bash
cd publicidad && cp ../web/img/jmm.png . && mkdir -p cuadros
node render.js "$PWD"
ffmpeg -f lavfi -i "aevalsrc='$(cat audio.txt)':s=44100:d=46" -af "highpass=f=40,aecho=0.8:0.6:70|140:0.22|0.12,volume=17.5dB" -ac 2 audio.wav
ffmpeg -framerate 30 -i cuadros/c%05d.jpg -i audio.wav -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k -shortest JARVIS_reel_vertical.mp4
```

Nota: en `audio.txt` cada sonido va dentro de `if(between(t,a,b), …, 0)`; multiplicar por `between` en lugar de usar `if` genera valores NaN (0 × infinito) que arruinan el audio.
