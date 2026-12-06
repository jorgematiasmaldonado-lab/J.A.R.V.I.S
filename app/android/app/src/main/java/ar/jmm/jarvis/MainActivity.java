// =====================================================================
// J.A.R.V.I.S. · Pantalla principal de la app de Android
// Autor: Maldonado Jorge Matias
//
// Muestra la misma web de Jarvis (incluida dentro de la app) y registra
// el complemento nativo propio (voz, huella, abrir WhatsApp).
// Fase 4B-2: cuando la abre la escucha de "Jarvis", prende la pantalla y,
// si el dueño lo permitió, se muestra sobre la pantalla bloqueada (la web
// pasa a una vista mínima). Apenas la pantalla se va, deja de poder
// mostrarse sobre el bloqueo.
// =====================================================================
package ar.jmm.jarvis;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JarvisNativoPlugin.class);
        // Antes de crear el puente: el complemento consume la marca de "despertar"
        despertar(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        despertar(intent);
        super.onNewIntent(intent);
    }

    /** Abierta por la escucha de "Jarvis": prende la pantalla y decide si se ve sobre el bloqueo. */
    private void despertar(Intent i) {
        if (i == null || !i.getBooleanExtra(EscuchaServicio.EXTRA_DESPERTAR, false)) return;
        EscuchaServicio.quitarAviso(this);
        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        boolean bloqueado = km != null && km.isKeyguardLocked();
        boolean sobreBloqueo = bloqueado && EscuchaServicio.responderBloqueado(this);
        mostrar(sobreBloqueo, true);
        // Sin permiso para responder bloqueado: pide desbloquear y responde después
        if (bloqueado && !sobreBloqueo && Build.VERSION.SDK_INT >= 26 && km != null) km.requestDismissKeyguard(this, null);
    }

    @Override
    public void onStop() {
        // La próxima vez que se bloquee, la app no queda a la vista
        mostrar(false, false);
        super.onStop();
    }

    @SuppressWarnings("deprecation")
    private void mostrar(boolean sobreBloqueo, boolean prender) {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(sobreBloqueo);
            setTurnScreenOn(prender);
        } else {
            int f = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED;
            if (sobreBloqueo) getWindow().addFlags(f); else getWindow().clearFlags(f);
            int p = WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
            if (prender) getWindow().addFlags(p); else getWindow().clearFlags(p);
        }
    }
}
