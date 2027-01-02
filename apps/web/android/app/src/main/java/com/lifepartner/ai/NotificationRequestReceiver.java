package com.lifepartner.ai;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class NotificationRequestReceiver extends BroadcastReceiver {
    private static final String TAG = "NotifRequestReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String actionIntent = intent.getAction();
        if (actionIntent == null) return;

        String action = "accept";
        if ("com.lifepartner.ai.ACTION_DECLINE_REQUEST".equals(actionIntent)) {
            action = "decline";
        } else if (!"com.lifepartner.ai.ACTION_ACCEPT_REQUEST".equals(actionIntent)) {
            action = intent.getStringExtra("action");
            if (action == null) action = "accept";
        }

        String interactionId = intent.getStringExtra("interactionId");
        int notificationId = intent.getIntExtra("notificationId", 0);

        if (interactionId == null || interactionId.trim().isEmpty()) {
            Log.e(TAG, "No interactionId found in request intent");
            return;
        }

        Log.i(TAG, "Received request action: " + action + " for interaction: " + interactionId);

        // 1. Immediately dismiss the notification card
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            if (notificationId != 0) {
                manager.cancel(notificationId);
            } else {
                manager.cancel(MyFirebaseMessagingService.safeNotificationId(interactionId));
            }
        }

        // 2. Hand off to WorkManager for reliable background delivery
        NotificationActionWorker.enqueueRequest(context, interactionId, action, notificationId);
    }
}
