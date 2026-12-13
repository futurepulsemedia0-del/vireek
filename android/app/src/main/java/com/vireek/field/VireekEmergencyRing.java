package com.vireek.field;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.util.Map;

/**
 * Looping ring for an emergency call on Android. Delivered as the FCM data message `emergency_ring`
 * (server flag ANDROID_INSISTENT_EMERGENCY=true, see send-push-notification) and handled by
 * {@link VireekRingMessagingService}.
 *
 * The notification uses the existing emergency channel ({@link VireekNotificationChannels#EMERGENCY}, ringtone sound)
 * plus Notification.FLAG_INSISTENT, so the channel sound repeats until the notification is opened, silenced, cancelled
 * (the server sends `emergency_ring_cancel` when the call is acknowledged anywhere) or times out after 60 seconds.
 * Below Android 8 no insistent flag is set: the notification behaves like a normal high-priority one.
 */
final class VireekEmergencyRing {
    private VireekEmergencyRing() {}

    static final String ACTION_SILENCE = "com.vireek.field.action.SILENCE_EMERGENCY_RING";
    static final String EXTRA_ID = "id";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_URL = "url";

    private static final String TAG = "vireek_emergency_ring";
    private static final long RING_TIMEOUT_MS = 60_000L;
    private static final String WEB_ORIGIN = "https://vireek.com";

    private static int pendingFlags() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    /** Only same-app dashboard/tech paths are opened; anything else falls back to the app's launch screen. */
    static Uri safeUri(String path) {
        if (path != null && path.startsWith("/") && !path.startsWith("//") && !path.contains("\\")
                && (path.startsWith("/dashboard") || path.startsWith("/tech"))) {
            return Uri.parse(WEB_ORIGIN + path);
        }
        return Uri.parse(WEB_ORIGIN + "/dashboard");
    }

    private static PendingIntent open(Context c, String id, String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, safeUri(url));
        i.setPackage(c.getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, id.hashCode(), i, pendingFlags());
    }

    private static NotificationCompat.Builder base(Context c, String channel, String id, String title, String body, String url) {
        return new NotificationCompat.Builder(c, channel)
                .setSmallIcon(R.drawable.ic_stat_vireek)
                .setColor(ContextCompat.getColor(c, R.color.vireek_notification))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(open(c, id, url));
    }

    static void show(Context c, Map<String, String> d) {
        String id = nz(d.get("id"));
        if (id.isEmpty()) return;
        String title = nz(d.get("title"));
        String body = nz(d.get("body"));
        String url = nz(d.get("url"));

        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return;
        VireekNotificationChannels.ensure(c);

        Intent silence = new Intent(c, VireekRingActionReceiver.class).setAction(ACTION_SILENCE)
                .putExtra(EXTRA_ID, id).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body).putExtra(EXTRA_URL, url);
        PendingIntent silencePi = PendingIntent.getBroadcast(c, id.hashCode(), silence, pendingFlags());

        Notification n = base(c, VireekNotificationChannels.EMERGENCY, id, title, body, url)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setTimeoutAfter(RING_TIMEOUT_MS)
                .addAction(0, c.getString(R.string.vireek_ring_silence), silencePi)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) n.flags |= Notification.FLAG_INSISTENT;

        try {
            nm.notify(TAG, id.hashCode(), n);
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS revoked between the check and the call: nothing more to do.
        }
    }

    /** Stops the ring but keeps the alert in the notification shade, quietly (quiet channel, no re-alert). */
    static void silence(Context c, String id, String title, String body, String url) {
        if (id == null || id.isEmpty()) return;
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        nm.cancel(TAG, id.hashCode());
        Notification n = base(c, VireekNotificationChannels.QUIET, id, nz(title), nz(body), nz(url))
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .build();
        try {
            nm.notify(TAG, id.hashCode(), n);
        } catch (SecurityException ignored) {
            // see show()
        }
    }

    /** The call was acknowledged somewhere else: remove the alert entirely. */
    static void cancel(Context c, String id) {
        if (id == null || id.isEmpty()) return;
        NotificationManagerCompat.from(c).cancel(TAG, id.hashCode());
    }
}
