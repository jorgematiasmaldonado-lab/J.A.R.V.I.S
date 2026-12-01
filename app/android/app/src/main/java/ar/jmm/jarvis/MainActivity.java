// =====================================================================
// J.A.R.V.I.S. · Pantalla principal de la app de Android
// Autor: Maldonado Jorge Matias
//
// Muestra la misma web de Jarvis (incluida dentro de la app) y registra
// el complemento nativo propio (voz, huella, abrir WhatsApp).
// =====================================================================
package ar.jmm.jarvis;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JarvisNativoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
