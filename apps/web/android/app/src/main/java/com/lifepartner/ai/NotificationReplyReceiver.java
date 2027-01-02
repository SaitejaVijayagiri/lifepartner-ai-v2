package com.lifepartner.ai;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;

import java.util.UUID;

public class NotificationReplyReceiver extends BroadcastReceiver {
    private static final String TAG = "ReplyReceiver";
    private static final String CHANNEL_ID = "lifepartner_chat";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !"com.lifepartner.ai.ACTION_REPLY".equals(intent.getAction())) return;

        CharSequence replyCharSequence = getMessageText(intent);
        String connId = intent.getStringExtra("connId");
        String senderName = intent.getStringExtra("senderName");
        int notificationId = intent.getIntExtra("notificationId", MyFirebaseMessagingService.safeNotificationId(connId));

        if (replyCharSequence == null || connId == null) return;
        final String replyText = replyCharSequence.toString().trim();
        if (replyText.isEmpty()) return;

        final String cleanConnId = connId.trim().toLowerCase();
        final String groupKey = "chat_" + cleanConnId;
        Log.d(TAG, "Reply text received for partner: " + connId);

        // Clear cached stacked message history for this contact on reply
        MyFirebaseMessagingService.clearMessageHistory(context, connId);

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);

        // 1. Immediately update grouped notification with RemoteInput history to clear inline spinner
        if (manager != null) {
            try {
                boolean isOnline = OfflineSyncManager.isNetworkAvailable(context);
                String statusText = isOnline ? "Sending: " + replyText : "Queued (will send when online): " + replyText;
                manager.notify(notificationId, buildStatusNotification(
                        context, senderName, statusText, replyText, groupKey, isOnline ? 10000 : 3500
                ));
            } catch (Exception e) {
                Log.w(TAG, "Could not update in-flight notification: " + e.getMessage());
            }
        }

        // 2. Ensure auth token exists before enqueuing background delivery
        SharedPreferences prefs = context.getSharedPreferences("LifePartnerPrefs", Context.MODE_PRIVATE);
        String authToken = prefs.getString("auth_token", null);
        if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) {
            Log.w(TAG, "No auth token in prefs. Queueing reply offline and launching chat.");
            OfflineSyncManager.queueOfflineReply(context, connId, replyText);
            OfflineSyncManager.showToast(context, "Opening LifePartner to complete reply 💬");
            cancelNotificationAndSummary(manager, notificationId, connId);
            launchPartnerChat(context, connId);
            return;
        }

        // 3. Hand off immediately to WorkManager (<50ms onReceive, zero ANR risk, automatic retry + idempotency)
        String idempotencyKey = UUID.randomUUID().toString();
        NotificationActionWorker.enqueueReply(context, connId, replyText, senderName, notificationId, idempotencyKey);
    }

    private android.app.Notification buildStatusNotification(
            Context context, String senderName, String contentText, String replyText, String groupKey, long timeoutMs
    ) {
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setContentTitle(senderName != null && !senderName.trim().isEmpty() ? senderName : "LifePartner AI")
                .setContentText(contentText)
                .setRemoteInputHistory(new CharSequence[]{replyText})
                .setGroup(groupKey)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setSilent(true)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true);
        if (timeoutMs > 0) {
            builder.setTimeoutAfter(timeoutMs);
        }
        return builder.build();
    }

    private void launchPartnerChat(Context context, String connId) {
        try {
            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setPackage(context.getPackageName());
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra("targetPath", "/chat/" + connId + "?focusReply=1");
            openIntent.setData(android.net.Uri.parse("lifepartner://chat/" + connId + "?focusReply=1"));
            context.startActivity(openIntent);
        } catch (Exception e) {
            Log.e(TAG, "Failed to launch MainActivity for reply: ", e);
        }
    }

    private void cancelNotificationAndSummary(NotificationManager manager, int notificationId, String connId) {
        if (manager == null) return;
        try {
            if (notificationId != 0) {
                manager.cancel(notificationId);
            }
            if (connId != null && !connId.trim().isEmpty()) {
                String groupKey = "chat_" + connId.trim().toLowerCase();
                manager.cancel(MyFirebaseMessagingService.safeNotificationId(groupKey));
            }
        } catch (Exception ignored) {}
    }

    private CharSequence getMessageText(Intent intent) {
        Bundle remoteInput = RemoteInput.getResultsFromIntent(intent);
        if (remoteInput != null) {
            return remoteInput.getCharSequence("key_text_reply");
        }
        return null;
    }
}
