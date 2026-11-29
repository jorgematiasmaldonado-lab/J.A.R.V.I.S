# "Núcleo cognitivo" de J.A.R.V.I.S. (animación 1080×1080, 20 s, en bucle)

**Autor:** Maldonado Jorge Matias

Paleta: cian (normal), rojo (escuchando / alerta, como el reactor de la app) y detalles dorados estilo holograma. Logo de JMM visible. Necesita `jmm.png` (copiarla de `web/img/`) junto a `cerebro.html`.

Visualización de ciencia ficción de la **arquitectura real** de Jarvis: canales, escudo de privacidad (seudonimización), núcleo (agente), herramientas, memoria vectorial, reloj (pg_cron) y servicios externos. Un mensaje recorre todo el circuito.

```bash
cd publicidad/cerebro && mkdir -p cuadros && node render.js "$PWD"
ffmpeg -f lavfi -i "aevalsrc='$(cat audio.txt)':s=44100:d=20" -af "highpass=f=40,aecho=0.8:0.55:60|130:0.25|0.12,volume=17.9dB" -ac 2 audio.wav
ffmpeg -framerate 30 -i cuadros/c%05d.png -i audio.wav -c:v libx264 -crf 19 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k -shortest JARVIS_nucleo_cognitivo.mp4
ffmpeg -framerate 30 -i cuadros/c%05d.png -vf "fps=10,scale=480:480:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" -loop 0 JARVIS_nucleo_cognitivo.gif
```
