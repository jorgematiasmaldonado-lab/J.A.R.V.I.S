// =====================================================================
// J.A.R.V.I.S. · Llamadas: anunciar quién llama y atender por voz (Fase 4C)
// Autor: Maldonado Jorge Matias
//
// Todo pasa DENTRO del celular: el número y el nombre no salen del
// teléfono, no van a Supabase ni a Gemini y no se guardan en ningún lado.
//   - El nombre se busca en los contactos del celular (solo lectura).
//   - El anuncio se dice con la voz del sistema (TextToSpeech).
//   - Atender y rechazar usan TelecomManager, con el permiso que el dueño
//     da a mano en Ajustes. Si Android no deja cortar, se silencia el timbre.
// La configuración vive en el celular (SharedPreferences): no es secreta.
// =====================================================================
package ar.jmm.jarvis;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.telecom.TelecomManager;

import androidx.core.content.ContextCompat;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

final class Llamadas {

    private Llamadas() { }

    private static final String PREFS = "llamadas";
    // Palabras que valen como "atender" o "rechazar" (se buscan en lo que entendió Vosk).
    // Sin flags: Android no admite UNICODE_CHARACTER_CLASS (cierra la app). Los bordes
    // de palabra se arman con \p{L}, que incluye las letras con tilde en Android y en Java.
    private static final String NO_LETRA_ANTES = "(?<!\\p{L})", NO_LETRA_DESPUES = "(?!\\p{L})";
    static final Pattern ATENDER = Pattern.compile(NO_LETRA_ANTES + "(atend|atiend|contest)\\p{L}*" + NO_LETRA_DESPUES);
    static final Pattern RECHAZAR = Pattern.compile(NO_LETRA_ANTES + "(rechaz|rechac|cort|colg|cuelg)\\p{L}*" + NO_LETRA_DESPUES);

    // -----------------------------------------------------------------
    // Configuración (la cambia la app desde Ajustes)
    // -----------------------------------------------------------------
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    /** Anunciar quién llama. */
    static boolean activo(Context c) { return prefs(c).getBoolean("activo", false); }
    /** Anunciar también sin auriculares ni auto (por el parlante). */
    static boolean siempre(Context c) { return prefs(c).getBoolean("siempre", false); }
    /** Atender o rechazar diciendo la palabra (necesita la escucha permanente). */
    static boolean porVoz(Context c) { return prefs(c).getBoolean("voz", true); }

    static void guardar(Context c, boolean activo, boolean siempre, boolean voz, String nombreVoz, float velocidad, float tono) {
        prefs(c).edit()
            .putBoolean("activo", activo).putBoolean("siempre", siempre).putBoolean("voz", voz)
            .putString("nombreVoz", nombreVoz == null ? "" : nombreVoz)
            .putFloat("velocidad", Math.max(0.5f, Math.min(velocidad, 2.0f)))
            .putFloat("tono", Math.max(0.5f, Math.min(tono, 2.0f)))
            .apply();
    }

    static boolean tienePermiso(Context c, String p) {
        return ContextCompat.checkSelfPermission(c, p) == PackageManager.PERMISSION_GRANTED;
    }

    /** ¿Puede atender y cortar? (Android 8 o más nuevo y con el permiso) */
    static boolean puedeAtender(Context c) {
        return Build.VERSION.SDK_INT >= 26 && tienePermiso(c, Manifest.permission.ANSWER_PHONE_CALLS);
    }

    // -----------------------------------------------------------------
    // ¿Corresponde anunciar? Solo con auriculares o el Bluetooth del auto,
    // salvo que el dueño haya elegido "siempre".
    // -----------------------------------------------------------------
    static boolean corresponde(Context c) {
        return activo(c) && (siempre(c) || hayAuriculares(c));
    }

    static boolean hayAuriculares(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
            if (Build.VERSION.SDK_INT >= 26 && t == AudioDeviceInfo.TYPE_USB_HEADSET) return true;
            if (Build.VERSION.SDK_INT >= 31 && (t == AudioDeviceInfo.TYPE_BLE_HEADSET || t == AudioDeviceInfo.TYPE_BLE_SPEAKER)) return true;
        }
        return false;
    }

    // -----------------------------------------------------------------
    // Qué decir
    // -----------------------------------------------------------------
    /** Nombre en los contactos del celular, o null si no está o no hay permiso. */
    static String nombreDe(Context c, String numero) {
        if (numero == null || numero.trim().isEmpty() || !tienePermiso(c, Manifest.permission.READ_CONTACTS)) return null;
        Uri uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(numero));
        try (Cursor cur = c.getContentResolver().query(uri, new String[] { ContactsContract.PhoneLookup.DISPLAY_NAME }, null, null, null)) {
            if (cur != null && cur.moveToFirst()) {
                String n = cur.getString(0);
                if (n != null && !n.trim().isEmpty()) return n.trim().length() > 60 ? n.trim().substring(0, 60) : n.trim();
            }
        } catch (Exception ignorada) { }
        return null;
    }

    /**
     * La frase del anuncio. Sin número (falta el permiso de ver el número):
     * solo avisa que hay una llamada. El número nunca se dice en voz alta.
     */
    static String frase(boolean hayNumero, String nombre, boolean conVoz) {
        String base;
        if (nombre != null) base = "Señor, lo llama " + nombre + ".";
        else if (hayNumero) base = "Señor, llama un número que no está en sus contactos.";
        else base = "Señor, tiene una llamada.";
        return conVoz ? base + " ¿Atiendo?" : base;
    }

    // -----------------------------------------------------------------
    // Atender y rechazar
    // -----------------------------------------------------------------
    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    static boolean atender(Context c) {
        if (Build.VERSION.SDK_INT < 26 || !puedeAtender(c)) return false;
        TelecomManager tm = (TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
        if (tm == null) return false;
        try { tm.acceptRingingCall(); return true; } catch (Exception e) { return false; }
    }

    /** Corta la llamada. Si Android no lo permite, silencia el timbre: devuelve "cortada" o "silenciada". */
    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    static String rechazar(Context c) {
        if (Build.VERSION.SDK_INT >= 28 && puedeAtender(c)) {
            TelecomManager tm = (TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
            try { if (tm != null && tm.endCall()) return "cortada"; } catch (Exception ignorada) { }
        }
        return silenciarTimbre(c) ? "silenciada" : "nada";
    }

    /** Baja el timbre a cero y guarda cómo estaba, para devolverlo al terminar la llamada. */
    private static boolean silenciarTimbre(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return false;
        try {
            SharedPreferences p = prefs(c);
            if (!p.contains("timbreVolumen")) {
                p.edit().putInt("timbreVolumen", am.getStreamVolume(AudioManager.STREAM_RING))
                    .putInt("timbreModo", am.getRingerMode()).apply();
            }
            am.setStreamVolume(AudioManager.STREAM_RING, 0, 0);
            return true;
        } catch (Exception e) {
            return false; // con "No molestar" Android no deja tocar el timbre
        }
    }

    /** Terminó la llamada: el timbre vuelve a como estaba. */
    static void devolverTimbre(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.contains("timbreVolumen")) return;
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        try {
            if (am != null) {
                am.setStreamVolume(AudioManager.STREAM_RING, p.getInt("timbreVolumen", 0), 0);
                am.setRingerMode(p.getInt("timbreModo", AudioManager.RINGER_MODE_NORMAL));
            }
        } catch (Exception ignorada) { }
        p.edit().remove("timbreVolumen").remove("timbreModo").apply();
    }

    // -----------------------------------------------------------------
    // Voz del anuncio (una sola instancia por proceso)
    // -----------------------------------------------------------------
    private static TextToSpeech tts;
    private static boolean ttsListo = false;
    private static final List<Runnable> pendientes = new ArrayList<>();
    private static Runnable alTerminar;
    private static final Handler principal = new Handler(Looper.getMainLooper());

    /** Dice la frase y llama a `fin` al terminar (también si falla). Siempre en el hilo principal. */
    static void decir(Context c, String texto, Runnable fin) {
        Context app = c.getApplicationContext();
        principal.post(() -> conTts(app, () -> {
            SharedPreferences p = prefs(app);
            String nombre = p.getString("nombreVoz", "");
            if (nombre != null && !nombre.isEmpty() && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) if (v.getName().equals(nombre)) { tts.setVoice(v); break; }
            }
            tts.setSpeechRate(p.getFloat("velocidad", 0.95f));
            tts.setPitch(p.getFloat("tono", 0.85f));
            alTerminar = fin;
            if (tts.speak(texto, TextToSpeech.QUEUE_FLUSH, null, "llamada") != TextToSpeech.SUCCESS) terminar();
        }, fin));
    }

    static void callar() {
        principal.post(() -> {
            alTerminar = null;
            if (tts != null) tts.stop();
        });
    }

    private static void terminar() {
        Runnable r = alTerminar;
        alTerminar = null;
        if (r != null) principal.post(r);
    }

    private static void conTts(Context app, Runnable listo, Runnable siFalla) {
        if (ttsListo) { listo.run(); return; }
        pendientes.add(listo);
        if (tts != null) return;
        tts = new TextToSpeech(app, estado -> principal.post(() -> {
            if (estado != TextToSpeech.SUCCESS) {
                pendientes.clear();
                tts = null;
                if (siFalla != null) siFalla.run();
                return;
            }
            Locale[] preferidos = { new Locale("es", "AR"), new Locale("es", "US"), new Locale("es", "ES"), new Locale("es") };
            for (Locale l : preferidos) {
                int r = tts.setLanguage(l);
                if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) break;
            }
            // Que se escuche como asistente (por los auriculares o el auto si están)
            int uso = Build.VERSION.SDK_INT >= 26 ? AudioAttributes.USAGE_ASSISTANT : AudioAttributes.USAGE_MEDIA;
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(uso).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { terminar(); }
                @Override public void onError(String id) { terminar(); }
                @Override public void onStop(String id, boolean interrumpida) { terminar(); }
            });
            ttsListo = true;
            List<Runnable> copia = new ArrayList<>(pendientes);
            pendientes.clear();
            for (Runnable p : copia) p.run();
        }));
    }
}
