// =====================================================================
// J.A.R.V.I.S. · Funciones nativas de Android para la web de Jarvis
// Autor: Maldonado Jorge Matias
//
// Escrito a mano, sin librerías de terceros (solo Android y AndroidX):
//   - verificarIdentidad: huella / rostro / PIN del celular antes de
//     confirmar una acción sensible (AndroidX Biometric).
//   - hablar / callar / voces: síntesis de voz del sistema (la WebView
//     de Android no trae la de los navegadores).
//   - escuchar / pararEscucha: reconocimiento de voz del sistema.
//     El audio lo procesa el servicio de voz del celular: nunca pasa por
//     Jarvis ni por el servidor.
//   - abrirExterno: abre WhatsApp, el teléfono o el navegador (solo
//     enlaces https y tel; nada de esquemas raros).
//   - palabraPrueba / palabraParar / bateria (Fase 4B-1): prueba de la
//     palabra "Jarvis" con Vosk, dentro del celular y sin internet (ver
//     PalabraJarvis). Solo con la app abierta, en la pantalla de prueba.
//   - escuchaEstado / escuchaConfigurar / pedirSuperposicion / bloqueo
//     (Fase 4B-2): escucha permanente con EscuchaServicio. Eventos para la
//     web: "despertar" (oyó "Jarvis") y "bloqueo" ({bloqueado}).
//   - contactosCelular / contactosPermiso (Fase 4E): lee (solo lee) los
//     contactos del teléfono y de la SIM: nombre y teléfonos. La lista va a
//     la web, que elige los pocos que coinciden con lo que dijo el dueño.
// Ninguna clave ni token vive acá.
// =====================================================================
package ar.jmm.jarvis;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(
    name = "JarvisNativo",
    permissions = {
        @Permission(alias = "microfono", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "contactos", strings = { Manifest.permission.READ_CONTACTS }),
        // Fase 4C: saber que suena una llamada, ver el número (para buscar el nombre) y atender o cortar
        @Permission(alias = "telefono", strings = { Manifest.permission.READ_PHONE_STATE }),
        @Permission(alias = "numero", strings = { Manifest.permission.READ_CALL_LOG }),
        @Permission(alias = "atender", strings = { Manifest.permission.ANSWER_PHONE_CALLS })
    }
)
public class JarvisNativoPlugin extends Plugin {

    // =================================================================
    // Escucha permanente de "Jarvis" (Fase 4B-2)
    // =================================================================
    private BroadcastReceiver pantalla;

    @Override
    public void load() {
        // Avisa a la web cuando se desbloquea o se apaga la pantalla
        pantalla = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                JSObject r = new JSObject();
                r.put("bloqueado", !Intent.ACTION_USER_PRESENT.equals(i.getAction()));
                notifyListeners("bloqueo", r);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_USER_PRESENT);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        ContextCompat.registerReceiver(getContext(), pantalla, f, ContextCompat.RECEIVER_NOT_EXPORTED);
        despertarSiCorresponde(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        despertarSiCorresponde(intent);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Con la app a la vista Android sí deja arrancar el micrófono (también después de reiniciar)
        arrancarEscuchaSiCorresponde();
    }

    private void arrancarEscuchaSiCorresponde() {
        Context c = getContext();
        if (!EscuchaServicio.activo(c) || EscuchaServicio.corriendo()) return;
        if (getPermissionState("microfono") != PermissionState.GRANTED) return;
        try { EscuchaServicio.iniciar(c); } catch (Exception ignorada) { }
    }

    private void despertarSiCorresponde(Intent i) {
        if (i == null || !i.getBooleanExtra(EscuchaServicio.EXTRA_DESPERTAR, false)) return;
        i.removeExtra(EscuchaServicio.EXTRA_DESPERTAR); // una sola vez
        JSObject r = estadoBloqueo();
        // retener: si la web todavía está cargando, lo recibe apenas escuche
        notifyListeners("despertar", r, true);
    }

    private JSObject estadoBloqueo() {
        KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        JSObject r = new JSObject();
        r.put("bloqueado", km != null && km.isKeyguardLocked());
        r.put("responder", EscuchaServicio.responderBloqueado(getContext()));
        return r;
    }

    @PluginMethod
    public void bloqueo(PluginCall call) { call.resolve(estadoBloqueo()); }

    private JSObject estadoEscucha() {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("activo", EscuchaServicio.activo(c));
        r.put("desde", EscuchaServicio.desde(c));
        r.put("hasta", EscuchaServicio.hasta(c));
        r.put("bloqueado", EscuchaServicio.responderBloqueado(c));
        r.put("corriendo", EscuchaServicio.corriendo());
        r.put("escuchando", EscuchaServicio.escuchandoAhora());
        r.put("superposicion", Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c));
        r.put("ultima", EscuchaServicio.ultimaDeteccion(c));
        r.put("xiaomi", "xiaomi".equalsIgnoreCase(Build.MANUFACTURER));
        if (Build.VERSION.SDK_INT >= 34) {
            android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            r.put("pantallaCompleta", nm == null || nm.canUseFullScreenIntent());
        } else {
            r.put("pantallaCompleta", true);
        }
        return r;
    }

    @PluginMethod
    public void escuchaEstado(PluginCall call) { call.resolve(estadoEscucha()); }

    @PluginMethod
    public void escuchaConfigurar(PluginCall call) {
        int desde = Math.max(0, Math.min(call.getInt("desde", 7 * 60), 1439));
        int hasta = Math.max(0, Math.min(call.getInt("hasta", 23 * 60), 1439));
        boolean activo = Boolean.TRUE.equals(call.getBoolean("activo", false));
        boolean bloqueado = Boolean.TRUE.equals(call.getBoolean("bloqueado", true));
        EscuchaServicio.guardar(getContext(), activo, desde, hasta, bloqueado);
        if (!activo) {
            EscuchaServicio.detener(getContext());
            call.resolve(estadoEscucha());
            return;
        }
        if (getPermissionState("microfono") != PermissionState.GRANTED) {
            requestPermissionForAlias("microfono", call, "permisoEscucha");
            return;
        }
        reiniciarEscucha(call);
    }

    @PermissionCallback
    private void permisoEscucha(PluginCall call) {
        if (getPermissionState("microfono") != PermissionState.GRANTED) {
            EscuchaServicio.guardar(getContext(), false, EscuchaServicio.desde(getContext()), EscuchaServicio.hasta(getContext()), EscuchaServicio.responderBloqueado(getContext()));
            call.reject("sin_permiso");
            return;
        }
        reiniciarEscucha(call);
    }

    private void reiniciarEscucha(PluginCall call) {
        try {
            // Si ya corre, vuelve a leer el horario nuevo
            EscuchaServicio.iniciar(getContext());
        } catch (Exception e) {
            call.reject("no_pude_iniciar");
            return;
        }
        getBridge().executeOnMainThread(() -> call.resolve(estadoEscucha()));
    }

    /**
     * Permisos propios de Xiaomi (HyperOS/MIUI): "Mostrar en pantalla de bloqueo"
     * y "Abrir ventanas nuevas en segundo plano". Si no existe esa pantalla,
     * abre la información de la app.
     */
    @PluginMethod
    public void abrirPermisosApp(PluginCall call) {
        Context c = getContext();
        Intent miui = new Intent("miui.intent.action.APP_PERM_EDITOR")
            .putExtra("extra_pkgname", c.getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { c.startActivity(miui); call.resolve(); return; } catch (Exception ignorada) { }
        try {
            c.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (Exception e) {
            call.reject("sin_ajuste");
        }
    }

    /** Android 14+: permiso para abrirse como una alarma sobre la pantalla bloqueada. */
    @PluginMethod
    public void pedirPantallaCompleta(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) { call.resolve(); return; }
        try {
            getContext().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (Exception e) {
            call.reject("sin_ajuste");
        }
    }

    // =================================================================
    // Llamadas (Fase 4C): anunciar quién llama y atender por voz.
    // El número y el nombre no salen del celular.
    // =================================================================
    private JSObject estadoLlamadas() {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("activo", Llamadas.activo(c));
        r.put("siempre", Llamadas.siempre(c));
        r.put("voz", Llamadas.porVoz(c));
        r.put("permisoTelefono", getPermissionState("telefono") == PermissionState.GRANTED);
        r.put("permisoNumero", getPermissionState("numero") == PermissionState.GRANTED);
        r.put("permisoContactos", getPermissionState("contactos") == PermissionState.GRANTED);
        r.put("permisoAtender", Llamadas.puedeAtender(c));
        r.put("puedeAtender", Build.VERSION.SDK_INT >= 26);
        r.put("auriculares", Llamadas.hayAuriculares(c));
        r.put("escucha", EscuchaServicio.activo(c));
        return r;
    }

    @PluginMethod
    public void llamadasEstado(PluginCall call) {
        try { call.resolve(estadoLlamadas()); } catch (Throwable e) { call.reject("llamadas_no_disponible"); }
    }

    @PluginMethod
    public void llamadasConfigurar(PluginCall call) {
        try { configurarLlamadas(call); } catch (Throwable e) { call.reject("llamadas_no_disponible"); }
    }

    private void configurarLlamadas(PluginCall call) {
        boolean activo = Boolean.TRUE.equals(call.getBoolean("activo", false));
        boolean siempre = Boolean.TRUE.equals(call.getBoolean("siempre", false));
        boolean voz = Boolean.TRUE.equals(call.getBoolean("voz", true));
        Llamadas.guardar(getContext(), activo, siempre, voz,
            recortar(call.getString("nombreVoz", ""), 200), call.getFloat("velocidad", 0.95f), call.getFloat("tono", 0.85f));
        if (!activo) { call.resolve(estadoLlamadas()); return; }
        List<String> faltan = new ArrayList<>();
        if (getPermissionState("telefono") != PermissionState.GRANTED) faltan.add("telefono");
        if (getPermissionState("numero") != PermissionState.GRANTED) faltan.add("numero");
        if (getPermissionState("contactos") != PermissionState.GRANTED) faltan.add("contactos");
        if (voz && Build.VERSION.SDK_INT >= 26 && getPermissionState("atender") != PermissionState.GRANTED) faltan.add("atender");
        if (faltan.isEmpty()) { call.resolve(estadoLlamadas()); return; }
        requestPermissionForAliases(faltan.toArray(new String[0]), call, "permisoLlamadas");
    }

    @PermissionCallback
    private void permisoLlamadas(PluginCall call) {
        // Sin saber que suena el teléfono no hay nada que anunciar
        if (getPermissionState("telefono") != PermissionState.GRANTED) {
            Context c = getContext();
            Llamadas.guardar(c, false, Llamadas.siempre(c), Llamadas.porVoz(c),
                Llamadas.prefs(c).getString("nombreVoz", ""), Llamadas.prefs(c).getFloat("velocidad", 0.95f), Llamadas.prefs(c).getFloat("tono", 0.85f));
            call.reject("sin_permiso");
            return;
        }
        // Sin ver el número o sin atender, igual funciona a medias: Ajustes muestra qué falta
        call.resolve(estadoLlamadas());
    }

    /** Dice un anuncio de ejemplo con la voz que se usará (nombre inventado). */
    @PluginMethod
    public void llamadasProbar(PluginCall call) {
        try {
            Llamadas.decir(getContext(), "Señor, así le anuncio las llamadas. " + Llamadas.frase(true, "Juan Pérez", Llamadas.porVoz(getContext())), call::resolve);
        } catch (Throwable e) { call.reject("llamadas_no_disponible"); }
    }

    // =================================================================
    // Contactos del teléfono y de la SIM (Fase 4E, solo lectura)
    // =================================================================
    private static final int MAX_CONTACTOS = 5000;

    @PluginMethod
    public void contactosPermiso(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permiso", getPermissionState("contactos") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void contactosCelular(PluginCall call) {
        if (getPermissionState("contactos") != PermissionState.GRANTED) {
            requestPermissionForAlias("contactos", call, "permisoContactos");
            return;
        }
        leerContactos(call);
    }

    @PermissionCallback
    private void permisoContactos(PluginCall call) {
        if (getPermissionState("contactos") == PermissionState.GRANTED) leerContactos(call);
        else call.reject("sin_permiso");
    }

    private void leerContactos(PluginCall call) {
        new Thread(() -> {
            java.util.LinkedHashMap<String, java.util.LinkedHashSet<String>> mapa = new java.util.LinkedHashMap<>();
            android.content.ContentResolver cr = getContext().getContentResolver();
            // 1) Teléfono (incluye la SIM en la mayoría de los celulares)
            try (android.database.Cursor c = cr.query(
                android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[] {
                    android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER },
                null, null, null)) {
                while (c != null && c.moveToNext() && mapa.size() < MAX_CONTACTOS) sumar(mapa, c.getString(0), c.getString(1));
            } catch (Exception ignorada) { }
            // 2) SIM directa (algunos Xiaomi no la muestran en la agenda)
            try (android.database.Cursor c = cr.query(Uri.parse("content://icc/adn"), null, null, null, null)) {
                if (c != null) {
                    int n = c.getColumnIndex("name"), t = c.getColumnIndex("number");
                    while (n >= 0 && t >= 0 && c.moveToNext() && mapa.size() < MAX_CONTACTOS) sumar(mapa, c.getString(n), c.getString(t));
                }
            } catch (Exception ignorada) { }
            JSArray lista = new JSArray();
            for (Map.Entry<String, java.util.LinkedHashSet<String>> e : mapa.entrySet()) {
                JSObject o = new JSObject();
                o.put("nombre", e.getKey());
                JSArray tels = new JSArray();
                int k = 0;
                for (String tel : e.getValue()) { if (k++ >= 5) break; tels.put(tel); }
                o.put("telefonos", tels);
                lista.put(o);
            }
            JSObject r = new JSObject();
            r.put("contactos", lista);
            call.resolve(r);
        }).start();
    }

    private static void sumar(Map<String, java.util.LinkedHashSet<String>> mapa, String nombre, String numero) {
        if (nombre == null || numero == null) return;
        String n = recortar(nombre.trim(), 120), t = recortar(numero.trim(), 40);
        if (n.length() < 2 || t.replaceAll("\\D", "").length() < 6) return;
        java.util.LinkedHashSet<String> s = mapa.get(n);
        if (s == null) { s = new java.util.LinkedHashSet<>(); mapa.put(n, s); }
        s.add(t);
    }

    /** Abre Ajustes de Android en "Mostrar sobre otras apps" para Jarvis. */
    @PluginMethod
    public void pedirSuperposicion(PluginCall call) {
        if (Build.VERSION.SDK_INT < 23) { call.resolve(); return; }
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("sin_ajuste");
        }
    }

    // =================================================================
    // Información básica (para Ajustes y para saber que estamos en la app)
    // =================================================================
    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("app", BuildConfig.VERSION_NAME);
        r.put("android", Build.VERSION.RELEASE);
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("fabricante", Build.MANUFACTURER);
        call.resolve(r);
    }

    // =================================================================
    // Huella / rostro / PIN
    // =================================================================
    private int autenticadores() {
        if (Build.VERSION.SDK_INT >= 30) {
            return BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        // En Android 9 y 10 la combinación "fuerte + PIN" no está soportada
        return BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    @PluginMethod
    public void verificarIdentidad(PluginCall call) {
        final String titulo = recortar(call.getString("titulo", "Confirmar con J.A.R.V.I.S."), 60);
        final String motivo = recortar(call.getString("motivo", ""), 140);
        final int auts = autenticadores();
        int puede = BiometricManager.from(getContext()).canAuthenticate(auts);
        if (puede != BiometricManager.BIOMETRIC_SUCCESS) {
            // Sin bloqueo de pantalla configurado: no hay con qué verificar.
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("sinBloqueo", true);
            call.resolve(r);
            return;
        }
        getActivity().runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                getActivity(),
                ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        JSObject r = new JSObject();
                        r.put("ok", true);
                        call.resolve(r);
                    }

                    @Override
                    public void onAuthenticationError(int codigo, @NonNull CharSequence texto) {
                        JSObject r = new JSObject();
                        r.put("ok", false);
                        r.put("motivo", texto.toString());
                        call.resolve(r);
                    }
                    // onAuthenticationFailed (un dedo no reconocido): el diálogo sigue abierto
                }
            );
            BiometricPrompt.PromptInfo.Builder info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(titulo)
                .setAllowedAuthenticators(auts);
            if (!motivo.isEmpty()) info.setSubtitle(motivo);
            prompt.authenticate(info.build());
        });
    }

    // =================================================================
    // Hablar (síntesis de voz del sistema)
    // =================================================================
    private TextToSpeech tts;
    private boolean ttsListo = false;
    private final List<Runnable> alIniciarTts = new ArrayList<>();
    private final Map<String, PluginCall> frases = new HashMap<>();
    private final AtomicInteger contador = new AtomicInteger();

    private void conTts(Runnable r) {
        if (ttsListo) { r.run(); return; }
        alIniciarTts.add(r);
        if (tts != null) return;
        tts = new TextToSpeech(getContext(), estado -> {
            if (estado == TextToSpeech.SUCCESS) {
                elegirIdioma();
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(String id) { terminarFrase(id, false); }
                    @Override public void onError(String id) { terminarFrase(id, true); }
                    @Override public void onStop(String id, boolean interrumpida) { terminarFrase(id, true); }
                });
                ttsListo = true;
                for (Runnable p : alIniciarTts) p.run();
            } else {
                for (PluginCall c : new ArrayList<>(frases.values())) c.reject("sin_voz");
                frases.clear();
            }
            alIniciarTts.clear();
        });
    }

    private void elegirIdioma() {
        Locale[] preferidos = { new Locale("es", "AR"), new Locale("es", "US"), new Locale("es", "ES"), new Locale("es") };
        for (Locale l : preferidos) {
            int r = tts.setLanguage(l);
            if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) return;
        }
    }

    private void terminarFrase(String id, boolean cortada) {
        PluginCall c;
        synchronized (frases) { c = frases.remove(id); }
        if (c == null) return;
        boolean quedan;
        synchronized (frases) { quedan = !frases.isEmpty(); }
        if (!quedan) EscuchaServicio.reanudarEn(800);
        JSObject r = new JSObject();
        r.put("cortada", cortada);
        c.resolve(r);
    }

    @PluginMethod
    public void hablar(PluginCall call) {
        final String texto = recortar(call.getString("texto", ""), 3000);
        if (texto.trim().isEmpty()) { call.resolve(); return; }
        final float velocidad = call.getFloat("velocidad", 1.0f);
        final float tono = call.getFloat("tono", 1.0f);
        final String voz = call.getString("voz", "");
        conTts(() -> {
            if (voz != null && !voz.isEmpty() && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) {
                    if (v.getName().equals(voz)) { tts.setVoice(v); break; }
                }
            }
            tts.setSpeechRate(Math.max(0.5f, Math.min(velocidad, 2.0f)));
            tts.setPitch(Math.max(0.5f, Math.min(tono, 2.0f)));
            String id = "j" + contador.incrementAndGet();
            synchronized (frases) { frases.put(id, call); }
            EscuchaServicio.pausar(120_000); // que no se escuche a sí mismo
            if (tts.speak(texto, TextToSpeech.QUEUE_ADD, null, id) != TextToSpeech.SUCCESS) terminarFrase(id, true);
        });
    }

    @PluginMethod
    public void callar(PluginCall call) {
        if (tts != null) tts.stop();
        List<String> ids;
        synchronized (frases) { ids = new ArrayList<>(frases.keySet()); }
        for (String id : ids) terminarFrase(id, true);
        call.resolve();
    }

    @PluginMethod
    public void voces(PluginCall call) {
        conTts(() -> {
            JSArray lista = new JSArray();
            if (tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) {
                    if (!v.getLocale().getLanguage().equals("es")) continue;
                    JSObject o = new JSObject();
                    o.put("nombre", v.getName());
                    o.put("idioma", v.getLocale().toLanguageTag());
                    o.put("red", v.isNetworkConnectionRequired());
                    lista.put(o);
                }
            }
            JSObject r = new JSObject();
            r.put("voces", lista);
            call.resolve(r);
        });
    }

    // =================================================================
    // Escuchar (reconocimiento de voz del sistema)
    // Se llama con nativeCallback: el mismo pedido recibe varios avisos
    // ({tipo: "listo" | "parcial" | "final" | "error" | "fin"}).
    // =================================================================
    private SpeechRecognizer reconocedor;
    private PluginCall escucha;

    @PluginMethod(returnType = PluginMethod.RETURN_CALLBACK)
    public void escuchar(PluginCall call) {
        call.setKeepAlive(true);
        if (getPermissionState("microfono") != PermissionState.GRANTED) {
            requestPermissionForAlias("microfono", call, "permisoMicrofono");
            return;
        }
        empezarEscucha(call);
    }

    @PermissionCallback
    private void permisoMicrofono(PluginCall call) {
        if (getPermissionState("microfono") == PermissionState.GRANTED) {
            empezarEscucha(call);
        } else {
            avisar(call, "error", "sin_permiso");
            avisar(call, "fin", null);
            getBridge().releaseCall(call);
        }
    }

    private void empezarEscucha(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            terminarEscucha(); // una sola escucha a la vez
            terminarPalabra(); // ni la prueba de Vosk al mismo tiempo
            EscuchaServicio.pausar(60_000); // ni la escucha permanente
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                avisar(call, "error", "sin_soporte");
                avisar(call, "fin", null);
                getBridge().releaseCall(call);
                return;
            }
            escucha = call;
            reconocedor = SpeechRecognizer.createSpeechRecognizer(getContext());
            reconocedor.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle p) { avisar(call, "listo", null); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float db) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onEvent(int tipo, Bundle p) { }

                @Override
                public void onPartialResults(Bundle p) {
                    String t = primero(p);
                    if (t != null) avisar(call, "parcial", t);
                }

                @Override
                public void onResults(Bundle p) {
                    String t = primero(p);
                    if (t != null) avisar(call, "final", t);
                    cerrarEscucha(call);
                }

                @Override
                public void onError(int codigo) {
                    avisar(call, "error", nombreError(codigo));
                    cerrarEscucha(call);
                }
            });
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("idioma", "es-AR"));
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            reconocedor.startListening(i);
        });
    }

    @PluginMethod
    public void pararEscucha(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            terminarEscucha();
            call.resolve();
        });
    }

    /** Corta la escucha en curso (si hay) y avisa "fin" a la web. */
    private void terminarEscucha() {
        if (reconocedor != null) {
            try { reconocedor.cancel(); } catch (Exception ignorada) { }
            try { reconocedor.destroy(); } catch (Exception ignorada) { }
            reconocedor = null;
        }
        if (escucha != null) {
            EscuchaServicio.reanudarEn(1500);
            PluginCall c = escucha;
            escucha = null;
            avisar(c, "fin", null);
            getBridge().releaseCall(c);
        }
    }

    private void cerrarEscucha(PluginCall call) {
        if (escucha == call) terminarEscucha();
    }

    private void avisar(PluginCall call, String tipo, String texto) {
        JSObject r = new JSObject();
        r.put("tipo", tipo);
        if (texto != null) r.put("texto", texto);
        call.resolve(r);
    }

    private static String primero(Bundle p) {
        if (p == null) return null;
        ArrayList<String> l = p.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return (l == null || l.isEmpty()) ? null : l.get(0);
    }

    private static String nombreError(int codigo) {
        switch (codigo) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "sin_permiso";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "red";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "sin_audio";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "ocupado";
            default: return "otro_" + codigo;
        }
    }

    // =================================================================
    // Prueba de la palabra "Jarvis" con Vosk (Fase 4B-1)
    // Eventos: {tipo: cargando | listo | parcial | final | detectada | error | fin, texto?}
    // =================================================================
    private final PalabraJarvis palabra = new PalabraJarvis();
    private PluginCall pruebaPalabra;

    @PluginMethod(returnType = PluginMethod.RETURN_CALLBACK)
    public void palabraPrueba(PluginCall call) {
        call.setKeepAlive(true);
        if (getPermissionState("microfono") != PermissionState.GRANTED) {
            requestPermissionForAlias("microfono", call, "permisoPalabra");
            return;
        }
        empezarPalabra(call);
    }

    @PermissionCallback
    private void permisoPalabra(PluginCall call) {
        if (getPermissionState("microfono") == PermissionState.GRANTED) {
            empezarPalabra(call);
        } else {
            avisar(call, "error", "sin_permiso");
            avisar(call, "fin", null);
            getBridge().releaseCall(call);
        }
    }

    private void empezarPalabra(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            terminarEscucha(); // el reconocedor del sistema y Vosk no pueden usar el micrófono a la vez
            terminarPalabra();
            EscuchaServicio.pausar(30 * 60_000); // la prueba usa el micrófono
            pruebaPalabra = call;
            String modo = "gramatica".equals(call.getString("modo")) ? "gramatica" : "libre";
            palabra.iniciar(getContext(), modo, (tipo, texto) -> {
                if (pruebaPalabra != call) return;
                avisar(call, tipo, texto == null ? null : recortar(texto, 200));
                if ("error".equals(tipo)) terminarPalabra();
            });
        });
    }

    @PluginMethod
    public void palabraParar(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            terminarPalabra();
            call.resolve();
        });
    }

    private void terminarPalabra() {
        palabra.parar();
        if (pruebaPalabra != null) {
            EscuchaServicio.reanudarEn(500);
            PluginCall c = pruebaPalabra;
            pruebaPalabra = null;
            avisar(c, "fin", null);
            getBridge().releaseCall(c);
        }
    }

    /** Nivel de batería (para medir cuánto gasta la escucha). */
    @PluginMethod
    public void bateria(PluginCall call) {
        BatteryManager bm = (BatteryManager) getContext().getSystemService(android.content.Context.BATTERY_SERVICE);
        JSObject r = new JSObject();
        r.put("nivel", bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
        r.put("cargando", bm != null && Build.VERSION.SDK_INT >= 23 && bm.isCharging());
        call.resolve(r);
    }

    // =================================================================
    // Abrir WhatsApp / teléfono / navegador
    // =================================================================
    @PluginMethod
    public void abrirExterno(PluginCall call) {
        String url = call.getString("url", "");
        Uri uri = Uri.parse(url == null ? "" : url);
        String esquema = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!esquema.equals("https") && !esquema.equals("tel")) {
            call.reject("enlace no permitido");
            return;
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, uri);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("no hay ninguna app para abrir ese enlace");
        }
    }

    // =================================================================
    @Override
    protected void handleOnDestroy() {
        if (tts != null) { tts.shutdown(); tts = null; ttsListo = false; }
        if (reconocedor != null) { reconocedor.destroy(); reconocedor = null; }
        palabra.parar();
        if (pantalla != null) {
            try { getContext().unregisterReceiver(pantalla); } catch (Exception ignorada) { }
            pantalla = null;
        }
    }

    private static String recortar(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }
}
