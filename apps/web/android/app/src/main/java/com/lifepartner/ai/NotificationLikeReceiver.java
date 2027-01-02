package com.lifepartner.ai;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class NotificationLikeReceiver extends BroadcastReceiver {
    private static final String TAG = "NotifLikeReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String messageId = intent.getStringExtra("messageId");
        int notificationId = intent.getIntExtra("notificationId", 0);
        String senderId = intent.getStringExtra("senderId");

        if (messageId == null || messageId.trim().isEmpty()) {
            Log.e(TAG, "No messageId found in Like intent");
            return;
        }

        // 1. Clear the notification immediately to feel responsive
        NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notificationManager != null) {
            if (notificationId != 0) {
                notificationManager.cancel(notificationId);
            }
            if (senderId != null && !senderId.trim().isEmpty()) {
                String groupKey = "chat_" + senderId.trim().toLowerCase();
                notificationManager.cancel(MyFirebaseMessagingService.safeNotificationId(groupKey));
            }
        }

        // 2. Hand off to WorkManager for reliable background delivery even when offline or app is killed
        NotificationActionWorker.enqueueLike(context, messageId, senderId, notificationId);
    }
}
