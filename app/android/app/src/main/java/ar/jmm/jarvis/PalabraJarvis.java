// =====================================================================
// J.A.R.V.I.S. · Palabra "Jarvis" con Vosk (Fase 4B-1: prueba)
// Autor: Maldonado Jorge Matias
//
// Reconocimiento de voz DENTRO del celular (Vosk, sin internet): el audio
// no sale del teléfono. En la 4B-1 solo se usa en la pantalla de prueba,
// con la app abierta, para medir aciertos, falsas alarmas y batería.
//   modo "libre":     reconoce cualquier palabra y busca variantes de
//                     "Jarvis" en el texto (muestra qué entendió).
//   modo "gramatica": el reconocedor solo elige entre las variantes y
//                     "[unk]" (cualquier otra cosa). Más preciso si el
//                     modelo conoce alguna de las variantes.
// El modelo viene dentro de la APK (assets/modelo-voz) y se copia una vez
// a la memoria interna de la app (no a la tarjeta ni a carpetas compartidas).
// =====================================================================
package ar.jmm.jarvis;

import android.content.Context;
import android.content.res.AssetManager;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

final class PalabraJarvis {

    interface Oyente {
        /** tipo: cargando | listo | parcial | final | detectada | error */
        void evento(String tipo, String texto);
    }

    private static final String CARPETA = "modelo-voz";
    private static final float FRECUENCIA = 16000.0f;
    /** Formas en que un reconocedor en español puede escribir "Jarvis". */
    static final String[] VARIANTES = { "jarvis", "yarvis", "jarbis", "yarbis", "harvis", "jervis", "charvis", "llarvis" };
    private static final Pattern DETECTA = Pattern.compile("\\b(" + android.text.TextUtils.join("|", VARIANTES) + ")\\b");
    /** Entre dos detecciones: así una misma palabra no cuenta dos veces. */
    private static final long PAUSA_MS = 1500;

    private static Model modelo; // se carga una sola vez por proceso
    private final ExecutorService hilo = Executors.newSingleThreadExecutor();
    private final Handler principal = new Handler(Looper.getMainLooper());
    private SpeechService servicio;
    private Recognizer reconocedor;
    private long ultimaDeteccion = 0;
    private volatile boolean activo = false;

    boolean activo() { return activo; }

    void iniciar(Context ctx, String modo, Oyente o) {
        parar();
        activo = true;
        o.evento("cargando", null);
        hilo.execute(() -> {
            try {
                if (modelo == null) {
                    LibVosk.setLogLevel(LogLevel.WARNINGS);
                    modelo = new Model(copiarModelo(ctx.getApplicationContext()).getAbsolutePath());
                }
                principal.post(() -> arrancar(modo, o));
            } catch (Exception e) {
                activo = false;
                principal.post(() -> o.evento("error", "no pude cargar el modelo de voz: " + e.getMessage()));
            }
        });
    }

    private void arrancar(String modo, Oyente o) {
        if (!activo) return;
        try {
            if ("gramatica".equals(modo)) {
                StringBuilder g = new StringBuilder("[");
                for (String v : VARIANTES) g.append('"').append(v).append("\", ");
                g.append("\"[unk]\"]");
                reconocedor = new Recognizer(modelo, FRECUENCIA, g.toString());
            } else {
                reconocedor = new Recognizer(modelo, FRECUENCIA);
            }
            servicio = new SpeechService(reconocedor, FRECUENCIA);
            servicio.startListening(new RecognitionListener() {
                @Override public void onPartialResult(String json) { revisar(o, "parcial", campo(json, "partial")); }
                @Override public void onResult(String json) { revisar(o, "final", campo(json, "text")); }
                @Override public void onFinalResult(String json) { revisar(o, "final", campo(json, "text")); }
                @Override public void onError(Exception e) { o.evento("error", e.getMessage()); }
                @Override public void onTimeout() { }
            });
            o.evento("listo", null);
        } catch (IOException e) {
            activo = false;
            o.evento("error", "no pude abrir el micrófono: " + e.getMessage());
        }
    }

    private void revisar(Oyente o, String tipo, String texto) {
        if (texto == null || texto.isEmpty()) return;
        String t = texto.toLowerCase(Locale.ROOT);
        o.evento(tipo, t);
        long ahora = System.currentTimeMillis();
        if (DETECTA.matcher(t).find() && ahora - ultimaDeteccion > PAUSA_MS) {
            ultimaDeteccion = ahora;
            o.evento("detectada", t);
        }
    }

    void parar() {
        activo = false;
        if (servicio != null) {
            try { servicio.stop(); } catch (Exception ignorada) { }
            try { servicio.shutdown(); } catch (Exception ignorada) { }
            servicio = null;
        }
        if (reconocedor != null) {
            try { reconocedor.close(); } catch (Exception ignorada) { }
            reconocedor = null;
        }
    }

    private static String campo(String json, String nombre) {
        try { return new JSONObject(json).optString(nombre, ""); } catch (Exception e) { return ""; }
    }

    // -----------------------------------------------------------------
    // Copia del modelo: assets → memoria interna (solo si cambió)
    // -----------------------------------------------------------------
    private static File copiarModelo(Context ctx) throws IOException {
        AssetManager am = ctx.getAssets();
        File destino = new File(ctx.getFilesDir(), CARPETA);
        String nuevo = leer(am.open(CARPETA + "/uuid"));
        File marca = new File(destino, "uuid");
        if (marca.exists() && nuevo.equals(leer(new FileInputStream(marca)))) return destino;
        borrar(destino);
        copiar(am, CARPETA, destino);
        return destino;
    }

    private static void copiar(AssetManager am, String ruta, File destino) throws IOException {
        String[] hijos = am.list(ruta);
        if (hijos == null || hijos.length == 0) {
            File padre = destino.getParentFile();
            if (padre != null && !padre.exists() && !padre.mkdirs()) throw new IOException("no pude crear " + padre);
            try (InputStream in = am.open(ruta); OutputStream out = new FileOutputStream(destino)) {
                byte[] b = new byte[64 * 1024];
                int n;
                while ((n = in.read(b)) > 0) out.write(b, 0, n);
            }
            return;
        }
        if (!destino.exists() && !destino.mkdirs()) throw new IOException("no pude crear " + destino);
        for (String h : hijos) copiar(am, ruta + "/" + h, new File(destino, h));
    }

    private static void borrar(File f) {
        File[] hijos = f.listFiles();
        if (hijos != null) for (File h : hijos) borrar(h);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    private static String leer(InputStream in) throws IOException {
        try (InputStream i = in) {
            byte[] b = new byte[256];
            int n = i.read(b);
            return n > 0 ? new String(b, 0, n, StandardCharsets.UTF_8).trim() : "";
        }
    }
}
