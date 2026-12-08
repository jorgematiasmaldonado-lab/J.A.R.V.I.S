// =====================================================================
// J.A.R.V.I.S. · Escucha permanente de la palabra "Jarvis" (Fase 4B-2)
// Autor: Maldonado Jorge Matias
//
// Servicio de Android en primer plano (tipo micrófono) con aviso fijo en
// la barra. Usa Vosk DENTRO del celular: el audio no sale del teléfono.
//   - Escucha solo dentro del horario elegido (por defecto 07:00 a 23:00).
//     Fuera del horario libera el micrófono.
//   - Al oír "Jarvis": se pausa, prende la pantalla y abre la app.
//   - Se pausa sola mientras la app escucha una pregunta o Jarvis habla,
//     y vuelve sola después.
//   - Android no deja arrancar el micrófono en segundo plano: el servicio
//     arranca solo con la app abierta (también después de reiniciar).
// La configuración vive en el celular (SharedPreferences): no es secreta.
// Fase 4C: durante una llamada la escucha de "Jarvis" se pausa. Cuando
// suena una llamada y corresponde, anuncia quién llama y espera, solo
// mientras suena, «atender» o «rechazar».
// =====================================================================
package ar.jmm.jarvis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.util.Calendar;
import java.util.Locale;

public class EscuchaServicio extends Service {

    static final String EXTRA_DESPERTAR = "jarvis_despertar";
    private static final String ACCION_APAGAR = "ar.jmm.jarvis.ESCUCHA_APAGAR";
    private static final String CANAL = "jarvis_escucha";
    private static final String CANAL_AVISO = "jarvis_desperto";
    private static final int ID = 4242;
    private static final int ID_AVISO = 4243;
    private static final String PREFS = "escucha";
    /** Después de "Jarvis", cuánto espera que la app tome la pregunta antes de volver a escuchar. */
    private static final long PAUSA_DESPERTAR_MS = 30_000;
    private static final long REINTENTO_MS = 30_000;
    /** Cuánto espera «atender» o «rechazar» después del anuncio. */
    private static final long ESPERA_ORDEN_MS = 25_000;

    private static EscuchaServicio instancia;

    private final PalabraJarvis palabra = new PalabraJarvis();
    private final Handler principal = new Handler(Looper.getMainLooper());
    private final Runnable revisar = this::revisar;
    private boolean escuchando = false;
    private long pausaHasta = 0;
    private String textoActual = "";
    /** Hay una llamada en curso (atendida o hecha por usted). */
    private boolean enLlamada = false;
    /** Suena una llamada y se espera «atender» o «rechazar». */
    private boolean esperandoOrden = false;
    private final Runnable vencerOrden = this::terminarOrden;

    // -----------------------------------------------------------------
    // Configuración (la cambia la app desde Ajustes)
    // -----------------------------------------------------------------
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static boolean activo(Context c) { return prefs(c).getBoolean("activo", false); }
    /** Minutos desde la medianoche. */
    static int desde(Context c) { return prefs(c).getInt("desde", 7 * 60); }
    static int hasta(Context c) { return prefs(c).getInt("hasta", 23 * 60); }
    static boolean responderBloqueado(Context c) { return prefs(c).getBoolean("bloqueado", true); }
    /** Última vez que oyó "Jarvis" (ms), para ver en Ajustes si la escucha funciona. */
    static long ultimaDeteccion(Context c) { return prefs(c).getLong("ultima", 0); }

    /** La app ya se abrió: se quita el aviso de "lo escuché". */
    static void quitarAviso(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(ID_AVISO);
    }

    static void guardar(Context c, boolean activo, int desde, int hasta, boolean bloqueado) {
        prefs(c).edit().putBoolean("activo", activo).putInt("desde", desde).putInt("hasta", hasta).putBoolean("bloqueado", bloqueado).apply();
    }

    static boolean corriendo() { return instancia != null; }
    static boolean escuchandoAhora() { return instancia != null && instancia.escuchando; }

    /** Solo con la app visible: Android no deja abrir el micrófono desde segundo plano. */
    static void iniciar(Context c) {
        ContextCompat.startForegroundService(c, new Intent(c, EscuchaServicio.class));
    }

    static void detener(Context c) { c.stopService(new Intent(c, EscuchaServicio.class)); }

    /** Suelta el micrófono un rato (la app escucha una pregunta o habla). */
    static void pausar(long ms) {
        EscuchaServicio s = instancia;
        if (s != null) s.principal.post(() -> s.pausarInterno(ms));
    }

    /** Vuelve a escuchar dentro de ms (si está en horario). */
    static void reanudarEn(long ms) {
        EscuchaServicio s = instancia;
        if (s != null) s.principal.post(() -> {
            s.pausaHasta = System.currentTimeMillis() + ms;
            s.programar(ms);
        });
    }

    /** Fase 4C: suena una llamada y corresponde anunciarla con espera de orden por voz. */
    static void llamadaEntrante(String frase) {
        EscuchaServicio s = instancia;
        if (s != null) s.principal.post(() -> s.anunciarLlamada(frase));
    }

    /** Fase 4C: empezó (true) o terminó (false) una llamada. */
    static void enLlamada(boolean activa) {
        EscuchaServicio s = instancia;
        if (s != null) s.principal.post(() -> s.cambiarLlamada(activa));
    }

    // -----------------------------------------------------------------
    // Ciclo de vida
    // -----------------------------------------------------------------
    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instancia = this;
        crearCanales();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACCION_APAGAR.equals(intent.getAction())) {
            prefs(this).edit().putBoolean("activo", false).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            Notification n = notificacion("Preparando la escucha…");
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(ID, n);
        } catch (Exception e) {
            // Sin permiso de micrófono o la app no estaba a la vista: no se puede
            stopSelf();
            return START_NOT_STICKY;
        }
        revisar();
        // Si Android cierra el servicio no se reinicia solo: el micrófono no
        // puede arrancar en segundo plano. Vuelve al abrir la app.
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        principal.removeCallbacksAndMessages(null);
        palabra.parar();
        escuchando = false;
        instancia = null;
        super.onDestroy();
    }

    // -----------------------------------------------------------------
    // Lógica
    // -----------------------------------------------------------------
    private void revisar() {
        principal.removeCallbacks(revisar);
        long ahora = System.currentTimeMillis();
        boolean horario = enHorario();
        boolean debe = horario && !enLlamada && !esperandoOrden && ahora >= pausaHasta;
        if (debe && !escuchando) empezar();
        else if (!debe && escuchando) { palabra.parar(); escuchando = false; }

        if (enLlamada || esperandoOrden) avisar("En pausa durante la llamada");
        else if (!horario) avisar("En pausa hasta las " + hhmm(desde(this)) + " · fuera de horario");
        else if (ahora < pausaHasta) avisar("En pausa un momento");
        else if (escuchando) avisar("Escuchando «Jarvis» · el audio no sale del celular");
        programar(ahora < pausaHasta ? Math.min(pausaHasta - ahora, 60_000) : 60_000);
    }

    private void programar(long ms) {
        principal.removeCallbacks(revisar);
        principal.postDelayed(revisar, Math.max(200, ms));
    }

    private void empezar() {
        escuchando = true;
        palabra.iniciar(this, "gramatica", (tipo, texto) -> principal.post(() -> {
            if (!escuchando) return;
            if ("detectada".equals(tipo)) despertar();
            else if ("error".equals(tipo)) {
                escuchando = false;
                pausarInterno(REINTENTO_MS);
            }
        }));
    }

    private void pausarInterno(long ms) {
        pausaHasta = Math.max(pausaHasta, System.currentTimeMillis() + ms);
        if (escuchando) { palabra.parar(); escuchando = false; }
        revisar();
    }

    // -----------------------------------------------------------------
    // Llamadas (Fase 4C)
    // -----------------------------------------------------------------
    private void anunciarLlamada(String frase) {
        // Suelta la palabra "Jarvis": mientras habla no escucha, así no se oye a sí mismo
        if (escuchando) { palabra.parar(); escuchando = false; }
        esperandoOrden = true;
        principal.removeCallbacks(vencerOrden);
        principal.postDelayed(vencerOrden, ESPERA_ORDEN_MS);
        revisar();
        Llamadas.decir(this, frase, () -> {
            if (esperandoOrden && LlamadaReceptor.sonando()) escucharOrden();
        });
    }

    /** Escucha libre (dentro del celular) y busca «atender» o «rechazar» en lo que entendió. */
    private void escucharOrden() {
        palabra.iniciar(this, "libre", (tipo, texto) -> principal.post(() -> {
            if (!esperandoOrden) return;
            if ("error".equals(tipo)) { terminarOrden(); return; }
            if (!"final".equals(tipo) || texto == null) return;
            boolean atender = Llamadas.ATENDER.matcher(texto).find();
            boolean rechazar = Llamadas.RECHAZAR.matcher(texto).find();
            if (atender == rechazar) return; // ninguna o las dos: sigue esperando
            terminarOrden();
            if (!LlamadaReceptor.sonando()) return;
            vibrar();
            if (atender) {
                if (!Llamadas.atender(this)) Llamadas.decir(this, "No pude atender, señor. Hágalo a mano.", null);
            } else {
                String r = Llamadas.rechazar(this);
                if ("silenciada".equals(r)) Llamadas.decir(this, "Android no me deja cortar, señor. La silencié.", null);
                else if (!"cortada".equals(r)) Llamadas.decir(this, "No pude rechazarla, señor.", null);
            }
        }));
    }

    private void terminarOrden() {
        principal.removeCallbacks(vencerOrden);
        if (!esperandoOrden) return;
        esperandoOrden = false;
        palabra.parar();
        // Un respiro antes de volver a esperar "Jarvis" (la llamada puede estar empezando)
        pausaHasta = Math.max(pausaHasta, System.currentTimeMillis() + 3_000);
        revisar();
    }

    private void cambiarLlamada(boolean activa) {
        principal.removeCallbacks(vencerOrden);
        if (esperandoOrden) { esperandoOrden = false; palabra.parar(); }
        enLlamada = activa;
        if (activa) {
            // Durante la llamada el micrófono es de la llamada
            if (escuchando) { palabra.parar(); escuchando = false; }
        } else {
            pausaHasta = Math.max(pausaHasta, System.currentTimeMillis() + 2_000);
        }
        revisar();
    }

    /** Oyó "Jarvis": suelta el micrófono y abre la app para escuchar la pregunta. */
    private void despertar() {
        pausaHasta = 0;
        pausarInterno(PAUSA_DESPERTAR_MS);
        prefs(this).edit().putLong("ultima", System.currentTimeMillis()).apply();
        vibrar();
        Intent i = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_DESPERTAR, true);
        PendingIntent pi = PendingIntent.getActivity(this, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // 1) Aviso "de pantalla completa", como el de una alarma: con la pantalla
        //    apagada o bloqueada, Android abre la app directamente.
        Notification n = new NotificationCompat.Builder(this, CANAL_AVISO)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("J.A.R.V.I.S.")
            .setContentText("Lo escuché, señor. Toque para hablar.")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setTimeoutAfter(PAUSA_DESPERTAR_MS)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .build();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(ID_AVISO, n);
        // 2) Con "Mostrar sobre otras apps", además se abre directo (pantalla encendida)
        boolean puede = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(this);
        if (puede) {
            try { startActivity(i); } catch (Exception ignorada) { }
        }
    }

    @SuppressWarnings("deprecation")
    private void vibrar() {
        Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (v == null) return;
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(150, VibrationEffect.DEFAULT_AMPLITUDE));
        else v.vibrate(150);
    }

    private boolean enHorario() {
        int d = desde(this), h = hasta(this);
        if (d == h) return true; // mismo horario = todo el día
        Calendar c = Calendar.getInstance();
        int m = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return d < h ? (m >= d && m < h) : (m >= d || m < h);
    }

    private static String hhmm(int minutos) {
        return String.format(Locale.ROOT, "%02d:%02d", minutos / 60, minutos % 60);
    }

    // -----------------------------------------------------------------
    // Aviso fijo en la barra (sin datos personales)
    // -----------------------------------------------------------------
    private void crearCanales() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel c = new NotificationChannel(CANAL, "Escucha de «Jarvis»", NotificationManager.IMPORTANCE_LOW);
        c.setDescription("Aviso fijo mientras Jarvis espera su nombre");
        c.setShowBadge(false);
        nm.createNotificationChannel(c);
        NotificationChannel a = new NotificationChannel(CANAL_AVISO, "Jarvis lo escuchó", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Si no puede abrirse solo, avisa para tocar y hablar");
        nm.createNotificationChannel(a);
    }

    private void avisar(String texto) {
        if (texto.equals(textoActual)) return;
        textoActual = texto;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(ID, notificacion(texto));
    }

    private Notification notificacion(String texto) {
        PendingIntent abrir = PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent apagar = PendingIntent.getService(this, 2,
            new Intent(this, EscuchaServicio.class).setAction(ACCION_APAGAR),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("J.A.R.V.I.S.")
            .setContentText(texto)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(abrir)
            .addAction(0, "Apagar escucha", apagar)
            .build();
    }
}
