package com.vireek.field;

import androidx.annotation.NonNull;

import com.google.firebase.messaging.RemoteMessage;

import io.capawesome.capacitorjs.plugins.firebase.messaging.MessagingService;

import java.util.Map;

/**
 * Replaces @capacitor-firebase/messaging's MessagingService in the manifest (see AndroidManifest.xml) so the emergency
 * ring data messages can be handled natively. Everything else, including token refresh and every other message, goes to
 * the plugin's own implementation through super, exactly as before.
 */
public class VireekRingMessagingService extends MessagingService {
    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();
        String kind = data.get("kind");
        if ("emergency_ring".equals(kind)) {
            VireekEmergencyRing.show(this, data);
            return;
        }
        if ("emergency_ring_cancel".equals(kind)) {
            VireekEmergencyRing.cancel(this, data.get("id"));
            return;
        }
        super.onMessageReceived(remoteMessage);
    }
}
