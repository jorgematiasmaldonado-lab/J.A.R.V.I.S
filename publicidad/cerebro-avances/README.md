# Reel "Así piensa Jarvis" (vertical 1080×1920, 64 s)

**Autor:** Maldonado Jorge Matias

Video publicitario grabado sobre la **web real** de Jarvis: la pantalla Cerebro a pantalla completa con consultas en vivo (rayos de sinapsis, escudo de privacidad, memoria y servicios), la pantalla Chat con la onda de voz, y paneles que explican el backend, el frontend y los avances. Supabase está simulado y los números son de **demostración**: no aparece ningún dato real. El `.mp4` no se guarda en el repo (es pesado).

| Segundos | Escena |
|---|---|
| 0 – 4.6 | Apertura: logo JMM y "Así piensa su asistente" |
| 4.6 – 22.6 | El Cerebro procesando consultas, con cuatro leyendas: entrada, escudo, razonamiento y sinapsis |
| 22.6 – 34.4 | Backend: Supabase, funciones, Gemini con códigos, memoria, reloj y respaldo |
| 35.4 – 46.6 | Frontend: PWA, app Android, reactor con onda de voz, confirmaciones y pruebas |
| 47.6 – 58 | Avances (90 %, Fase 4S) y lo que viene |
| 58 – 64 | Cierre: J.A.R.V.I.S., desarrollador y empresa |

| Archivo | Qué es |
|---|---|
| `render.js` | Abre la web con Playwright, maneja el reloj del navegador y captura los 1920 cuadros. Tiene el guion de consultas. |
| `escena.js` | Capa de textos (apertura, leyendas, paneles y cierre) que se dibuja encima de la web. |
| `audio.py` | Banda sonora de síntesis propia (sin derechos de terceros), sincronizada con el guion. Necesita numpy. |

## Regenerar

Necesita Node con Playwright (el de `pruebas-web/`), Python con numpy y ffmpeg. Tarda unos 30 minutos.

```bash
cd publicidad/cerebro-avances
node render.js cuadros               # vista previa de algunos segundos: node render.js prueba 8 30 52
python3 audio.py audio.wav
ffmpeg -framerate 30 -i cuadros/c%05d.jpg -i audio.wav -af loudnorm=I=-15:TP=-1.5 \
  -c:v libx264 -crf 19 -preset slow -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -shortest JARVIS_asi_piensa.mp4
```
