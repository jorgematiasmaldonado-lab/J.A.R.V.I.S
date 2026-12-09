// =====================================================================
// J.A.R.V.I.S. · Receptor del estado del teléfono (Fase 4C)
// Autor: Maldonado Jorge Matias
//
// Android avisa cuando una llamada suena, se atiende o termina. Este
// receptor solo decide qué hacer; el número se usa para buscar el nombre
// en los contactos y se descarta: no se guarda ni sale del celular.
//   - Suena: si corresponde, anuncia quién llama. Si la escucha permanente
//     está andando, además espera «atender» o «rechazar».
//   - Atendida (o llamada que usted hace): la escucha de "Jarvis" se pausa.
//   - Terminó: la escucha vuelve y el timbre queda como estaba.
// Android manda el aviso de "suena" dos veces: una sin número y otra con
// número (si hay permiso de verlo). Se anuncia una sola vez.
// =====================================================================
package ar.jmm.jarvis;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.telephony.TelephonyManager;

public class LlamadaReceptor extends BroadcastReceiver {

    /** Si en este tiempo no llega el aviso con número, se anuncia sin nombre. */
    private static final long ESPERA_NUMERO_MS = 700;
    /** Tiempo máximo que el receptor sigue vivo para terminar el anuncio (sin la escucha). */
    private static final long MAX_ANUNCIO_MS = 9_000;

    private static final Handler principal = new Handler(Looper.getMainLooper());
    private static String ultimoEstado = TelephonyManager.EXTRA_STATE_IDLE;
    private static boolean anunciada = false;
    private static Runnable sinNumero;
    private static PendingResult esperando;

    /** Llegó el aviso con número (o la llamada cambió): se deja de esperar y se libera el receptor anterior. */
    private static void cancelarEspera() {
        if (sinNumero != null) { principal.removeCallbacks(sinNumero); sinNumero = null; }
        if (esperando != null) { esperando.finish(); esperando = null; }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context c, Intent i) {
        // Un error en las llamadas nunca debe cerrar la app ni molestar al teléfono
        try { recibir(c, i); } catch (Throwable ignorada) { }
    }

    @SuppressWarnings("deprecation")
    private void recibir(Context c, Intent i) {
        if (i == null || !TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(i.getAction())) return;
        String estado = i.getStringExtra(TelephonyManager.EXTRA_STATE);
        if (estado == null) return;
        // Solo llega con el permiso de ver el número; si no, viene vacío
        String numero = i.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER);
        Context app = c.getApplicationContext();

        if (TelephonyManager.EXTRA_STATE_RINGING.equals(estado)) {
            ultimoEstado = estado;
            if (anunciada || !Llamadas.corresponde(app)) return;
            boolean hayNumero = numero != null && !numero.trim().isEmpty();
            boolean puedeVerNumero = Llamadas.tienePermiso(app, Manifest.permission.READ_CALL_LOG);
            if (!hayNumero && puedeVerNumero) {
                // Llega primero sin número: espera un momento el segundo aviso
                if (sinNumero == null) {
                    PendingResult pr = goAsync();
                    esperando = pr;
                    sinNumero = () -> { sinNumero = null; esperando = null; anunciar(app, false, null, pr); };
                    principal.postDelayed(sinNumero, ESPERA_NUMERO_MS);
                }
                return;
            }
            cancelarEspera();
            anunciar(app, hayNumero, hayNumero ? Llamadas.nombreDe(app, numero) : null, goAsync());
            return;
        }

        // Atendida o terminada
        cancelarEspera();
        anunciada = false;
        Llamadas.callar();
        if (TelephonyManager.EXTRA_STATE_OFFHOOK.equals(estado)) {
            ultimoEstado = estado;
            EscuchaServicio.enLlamada(true);
        } else if (TelephonyManager.EXTRA_STATE_IDLE.equals(estado)) {
            ultimoEstado = estado;
            EscuchaServicio.enLlamada(false);
            Llamadas.devolverTimbre(app);
        }
    }

    /** ¿Sigue sonando? (para no atender una llamada que ya terminó) */
    static boolean sonando() { return TelephonyManager.EXTRA_STATE_RINGING.equals(ultimoEstado); }

    private static void anunciar(Context app, boolean hayNumero, String nombre, PendingResult pr) {
        if (anunciada || !sonando()) { if (pr != null) pr.finish(); return; }
        anunciada = true;
        boolean conVoz = Llamadas.porVoz(app) && Llamadas.puedeAtender(app) && EscuchaServicio.corriendo();
        String frase = Llamadas.frase(hayNumero, nombre, conVoz);
        if (conVoz) {
            // La escucha permanente (con el micrófono ya en primer plano) se encarga del resto
            EscuchaServicio.llamadaEntrante(frase);
            if (pr != null) pr.finish();
            return;
        }
        // Solo el anuncio: el receptor sigue vivo hasta que termina de hablar
        final boolean[] cerrado = { false };
        Runnable cerrar = () -> { if (!cerrado[0]) { cerrado[0] = true; if (pr != null) pr.finish(); } };
        principal.postDelayed(cerrar, MAX_ANUNCIO_MS);
        Llamadas.decir(app, frase, cerrar);
    }
}
