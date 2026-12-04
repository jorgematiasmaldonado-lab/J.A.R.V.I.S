# Video promocional de J.A.R.V.I.S. para redes (60 s)

**Autor:** Maldonado Jorge Matias

Video para **Instagram, WhatsApp y Facebook**, hablándole al público de vos. Grabado sobre la **web real** de Jarvis (Cerebro a pantalla completa y Chat con la onda de voz) con Supabase simulado y datos de **demostración**: no aparece ningún dato real. Los `.mp4` no se guardan en el repo.

| Formato | Tamaño | Para |
|---|---|---|
| Vertical 9:16 | 1080×1920 | Reels, Historias, Estados de WhatsApp y Reels de Facebook |
| Feed 4:5 | 1080×1350 | Publicaciones del feed de Instagram y Facebook |

| Segundos | Escena |
|---|---|
| 0 – 3.4 | Gancho: "¿Y si tu celular pensara con vos?" y destello |
| 3.4 – 7.6 | "Te presento a J.A.R.V.I.S." |
| 7.6 – 20 | Voz y texto, organización, memoria y documentos (Cerebro en acción) |
| 20.4 – 31 | Chat: responde hablando; app, web y Telegram |
| 31.4 – 43.2 | Privacidad, control (nada sin tu OK) y seguridad |
| 43.6 – 51 | Lo que viene: decir "Jarvis" con el celu en el bolsillo; proyecto al 90 % |
| 51 – 60 | Cierre: J.A.R.V.I.S., desarrollador, JMM y contacto |

| Archivo | Qué es |
|---|---|
| `render.js` | Abre la web con Playwright, maneja el reloj del navegador y captura los 1800 cuadros de cada formato. |
| `escena.js` | Capa de textos (gancho, frases, lo que viene y cierre). |
| `audio.py` | Música de síntesis propia (sin derechos de terceros), sincronizada con el guion. Necesita numpy. |

## Regenerar

Necesita Node con Playwright (el de `pruebas-web/`), Python con numpy, ffmpeg y las fuentes Inter y JetBrains Mono. Cada formato tarda unos 30 minutos. El contacto del cierre va por variables de entorno: el número de WhatsApp no se guarda en el repo.

```bash
cd publicidad/promo-redes
export CONTACTO_EMAIL="..." CONTACTO_WHATSAPP="..."
node render.js cuadros-vertical vertical      # vista previa: node render.js prueba vertical 2 9 33
node render.js cuadros-feed feed
python3 audio.py audio.wav
for f in vertical feed; do
  ffmpeg -framerate 30 -i cuadros-$f/c%05d.jpg -i audio.wav -af loudnorm=I=-14:TP=-1.5 \
    -c:v libx264 -crf 19 -preset slow -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -shortest JARVIS_promo_$f.mp4
done
```
