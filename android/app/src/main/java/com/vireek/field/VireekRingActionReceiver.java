package com.vireek.field;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Handles the "Silence" action on the emergency ring notification. Not exported; only our own PendingIntent reaches it. */
public class VireekRingActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !VireekEmergencyRing.ACTION_SILENCE.equals(intent.getAction())) return;
        VireekEmergencyRing.silence(
                context,
                intent.getStringExtra(VireekEmergencyRing.EXTRA_ID),
                intent.getStringExtra(VireekEmergencyRing.EXTRA_TITLE),
                intent.getStringExtra(VireekEmergencyRing.EXTRA_BODY),
                intent.getStringExtra(VireekEmergencyRing.EXTRA_URL));
    }
}
