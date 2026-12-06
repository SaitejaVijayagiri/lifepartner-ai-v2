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

public class NotificationReplyReceiver extends BroadcastReceiver {
    private static final String TAG = "ReplyReceiver";
    private static final String CHANNEL_ID = "lifepartner_chat";
    private static final int REPLY_ACK_DELAY_MS = 850;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && "com.lifepartner.ai.ACTION_REPLY".equals(intent.getAction())) {
            CharSequence replyCharSequence = getMessageText(intent);
            String connId = intent.getStringExtra("connId");
            String senderName = intent.getStringExtra("senderName");
            int notificationId = intent.getIntExtra("notificationId", connId != null ? Math.abs(connId.trim().toLowerCase().hashCode()) : 0);

            if (replyCharSequence != null && connId != null) {
                final String replyText = replyCharSequence.toString().trim();
                if (replyText.isEmpty()) return;

                final String cleanConnId = connId.trim().toLowerCase();
                final String groupKey = "chat_" + cleanConnId;
                Log.d(TAG, "Reply text received for partner: " + connId + ", senderName: " + senderName);

                // Clear cached stacked message history for this contact on reply
                SharedPreferences prefs = context.getSharedPreferences("LifePartnerPrefs", Context.MODE_PRIVATE);
                prefs.edit()
                        .remove("chat_msg_history_" + connId)
                        .remove("chat_msg_history_" + cleanConnId)
                        .apply();

                NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);

                // 1. Immediately update grouped notification with RemoteInput history to clear inline spinner
                if (manager != null) {
                    try {
                        manager.notify(notificationId, buildStatusNotification(
                                context, senderName, "Sending: " + replyText, replyText, groupKey, -1
                        ));
                    } catch (Exception e) {
                        Log.w(TAG, "Could not update in-flight notification: " + e.getMessage());
                    }
                }

                // 2. Check auth token
                String authToken = prefs.getString("auth_token", null);

                if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) {
                    Log.w(TAG, "No auth token in prefs. Queueing reply offline and launching chat.");
                    OfflineSyncManager.queueOfflineReply(context, connId, replyText);
                    OfflineSyncManager.showToast(context, "Opening LifePartner to complete reply 💬");

                    cancelNotificationAndSummary(manager, notificationId, connId);
                    launchPartnerChat(context, connId);
                    return;
                }

                // 3. Check connectivity
                if (!OfflineSyncManager.isNetworkAvailable(context)) {
                    Log.i(TAG, "Device is offline. Queueing reply for background sync.");
                    OfflineSyncManager.queueOfflineReply(context, connId, replyText);
                    if (manager != null) {
                        try {
                            manager.notify(notificationId, buildStatusNotification(
                                    context, senderName, "Reply queued (will send when online) 💬", replyText, groupKey, 3000
                            ));
                        } catch (Exception ignored) {}
                    }
                    return;
                }

                // 4. Device is online: execute immediately inside goAsync worker lifecycle
                final PendingResult pendingResult = goAsync();
                new Thread(() -> {
                    try {
                        OfflineSyncManager.DeliveryStatus status = OfflineSyncManager.executeSendReplyWithStatus(connId, replyText, authToken);
                        if (status == OfflineSyncManager.DeliveryStatus.OK) {
                            OfflineSyncManager.executeMarkRead(connId, authToken);
                            MainActivity.notifyNativeReplySent(connId, replyText);

                            String displayName = (senderName != null && !senderName.trim().isEmpty()) ? senderName : "partner";
                            OfflineSyncManager.showToast(context, "Reply sent to " + displayName + "! 💬");
                            Log.i(TAG, "Reply delivered successfully to " + connId);

                            if (manager != null) {
                                try {
                                    manager.notify(notificationId, buildStatusNotification(
                                            context, senderName, "Replied: " + replyText, replyText, groupKey, REPLY_ACK_DELAY_MS
                                    ));
                                } catch (Exception ignored) {}
                            }

                            try {
                                Thread.sleep(REPLY_ACK_DELAY_MS);
                            } catch (InterruptedException ignored) {
                                Thread.currentThread().interrupt();
                            }
                            cancelNotificationAndSummary(manager, notificationId, connId);
                        } else if (status == OfflineSyncManager.DeliveryStatus.AUTH_ERROR) {
                            Log.w(TAG, "Auth rejected sending inline reply. Queueing reply and prompting sign in.");
                            OfflineSyncManager.queueOfflineReply(context, connId, replyText);
                            OfflineSyncManager.showToast(context, "Session expired — open LifePartner to sign in");
                            cancelNotificationAndSummary(manager, notificationId, connId);
                        } else {
                            Log.w(TAG, "Server returned retryable error sending reply. Queueing offline.");
                            OfflineSyncManager.queueOfflineReply(context, connId, replyText);
                            cancelNotificationAndSummary(manager, notificationId, connId);
                        }
                    } catch (Exception e) {
                        Log.e(TAG, "Failed to send reply: ", e);
                        OfflineSyncManager.queueOfflineReply(context, connId, replyText);
                        cancelNotificationAndSummary(manager, notificationId, connId);
                    } finally {
                        pendingResult.finish();
                    }
                }).start();
            }
        }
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
            openIntent.putExtra("targetPath", "/chat/" + connId);
            openIntent.setData(android.net.Uri.parse("lifepartner://chat/" + connId));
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
                manager.cancel(Math.abs(groupKey.hashCode()));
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
