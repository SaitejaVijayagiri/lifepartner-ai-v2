package com.lifepartner.ai;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.concurrent.TimeUnit;

/**
 * Reliable background worker for notification inline actions (Reply, Like, Accept/Decline Request).
 * Replaces BroadcastReceiver.goAsync() + raw threads (which risk ANR on slow networks or Cloud Run
 * cold starts) with WorkManager persistence, network constraints, exponential backoff, and
 * idempotency keys so retries never duplicate messages.
 */
public class NotificationActionWorker extends Worker {
    private static final String TAG = "NotifActionWorker";
    private static final String PREFS_NAME = "LifePartnerPrefs";
    private static final String CHANNEL_ID = "lifepartner_chat";
    private static final int MAX_ATTEMPTS = 5;

    public static final String ACTION_REPLY = "reply";
    public static final String ACTION_LIKE = "like";
    public static final String ACTION_REQUEST = "request";

    public static final String KEY_ACTION_TYPE = "actionType";
    public static final String KEY_CONN_ID = "connId";
    public static final String KEY_REPLY_TEXT = "replyText";
    public static final String KEY_SENDER_NAME = "senderName";
    public static final String KEY_NOTIFICATION_ID = "notificationId";
    public static final String KEY_IDEMPOTENCY_KEY = "idempotencyKey";
    public static final String KEY_MESSAGE_ID = "messageId";
    public static final String KEY_INTERACTION_ID = "interactionId";
    public static final String KEY_REQUEST_ACTION = "requestAction";

    public NotificationActionWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    public static void enqueueReply(
            @NonNull Context context,
            @NonNull String connId,
            @NonNull String replyText,
            String senderName,
            int notificationId,
            @NonNull String idempotencyKey
    ) {
        Data input = new Data.Builder()
                .putString(KEY_ACTION_TYPE, ACTION_REPLY)
                .putString(KEY_CONN_ID, connId)
                .putString(KEY_REPLY_TEXT, replyText)
                .putString(KEY_SENDER_NAME, senderName != null ? senderName : "")
                .putInt(KEY_NOTIFICATION_ID, notificationId)
                .putString(KEY_IDEMPOTENCY_KEY, idempotencyKey)
                .build();

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(NotificationActionWorker.class)
                .setInputData(input)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
                .addTag("lp_notif_reply")
                .build();

        String uniqueName = "lp_reply_" + connId.trim().toLowerCase();
        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork(uniqueName, ExistingWorkPolicy.APPEND_OR_REPLACE, work);
    }

    public static void enqueueLike(
            @NonNull Context context,
            @NonNull String messageId,
            String senderId,
            int notificationId
    ) {
        Data input = new Data.Builder()
                .putString(KEY_ACTION_TYPE, ACTION_LIKE)
                .putString(KEY_MESSAGE_ID, messageId)
                .putString(KEY_CONN_ID, senderId != null ? senderId : "")
                .putInt(KEY_NOTIFICATION_ID, notificationId)
                .build();

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(NotificationActionWorker.class)
                .setInputData(input)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
                .addTag("lp_notif_like")
                .build();

        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork("lp_like_" + messageId, ExistingWorkPolicy.KEEP, work);
    }

    public static void enqueueRequest(
            @NonNull Context context,
            @NonNull String interactionId,
            @NonNull String requestAction,
            int notificationId
    ) {
        Data input = new Data.Builder()
                .putString(KEY_ACTION_TYPE, ACTION_REQUEST)
                .putString(KEY_INTERACTION_ID, interactionId)
                .putString(KEY_REQUEST_ACTION, requestAction)
                .putInt(KEY_NOTIFICATION_ID, notificationId)
                .build();

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(NotificationActionWorker.class)
                .setInputData(input)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
                .addTag("lp_notif_request")
                .build();

        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork("lp_req_" + interactionId, ExistingWorkPolicy.REPLACE, work);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        Data data = getInputData();
        String actionType = data.getString(KEY_ACTION_TYPE);
        if (actionType == null) return Result.failure();

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String authToken = prefs.getString("auth_token", null);
        if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) {
            Log.w(TAG, "Missing auth token for action=" + actionType);
            if (ACTION_REPLY.equals(actionType)) {
                showSessionExpiredNotification(context, data.getString(KEY_CONN_ID));
            }
            return Result.failure();
        }

        if (ACTION_REPLY.equals(actionType)) {
            return handleReply(context, data, authToken);
        } else if (ACTION_LIKE.equals(actionType)) {
            return handleLike(context, data, authToken);
        } else if (ACTION_REQUEST.equals(actionType)) {
            return handleRequest(context, data, authToken);
        }
        return Result.failure();
    }

    private Result handleReply(Context context, Data data, String authToken) {
        String connId = data.getString(KEY_CONN_ID);
        String replyText = data.getString(KEY_REPLY_TEXT);
        String senderName = data.getString(KEY_SENDER_NAME);
        String idempotencyKey = data.getString(KEY_IDEMPOTENCY_KEY);
        int notificationId = data.getInt(KEY_NOTIFICATION_ID, 0);

        if (connId == null || replyText == null || replyText.trim().isEmpty()) {
            return Result.failure();
        }

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        OfflineSyncManager.DeliveryStatus status = OfflineSyncManager.executeSendReplyWithStatus(
                connId, replyText, authToken, idempotencyKey
        );

        if (status == OfflineSyncManager.DeliveryStatus.OK) {
            OfflineSyncManager.executeMarkRead(connId, authToken);
            MainActivity.notifyNativeReplySent(connId, replyText);

            String displayName = (senderName != null && !senderName.trim().isEmpty()) ? senderName : "partner";
            OfflineSyncManager.showToast(context, "Reply sent to " + displayName + "! 💬");
            cancelNotificationAndSummary(manager, notificationId, connId);
            return Result.success();
        }

        if (status == OfflineSyncManager.DeliveryStatus.AUTH_ERROR) {
            Log.w(TAG, "Auth rejected inline reply (401/403). Stopping retries.");
            cancelNotificationAndSummary(manager, notificationId, connId);
            showSessionExpiredNotification(context, connId);
            return Result.failure();
        }

        if (getRunAttemptCount() >= MAX_ATTEMPTS) {
            Log.w(TAG, "Giving up inline reply after " + MAX_ATTEMPTS + " attempts.");
            cancelNotificationAndSummary(manager, notificationId, connId);
            OfflineSyncManager.showToast(context, "Could not send reply. Please open LifePartner AI.");
            return Result.failure();
        }

        Log.i(TAG, "Retrying inline reply (attempt " + (getRunAttemptCount() + 1) + ")");
        return Result.retry();
    }

    private Result handleLike(Context context, Data data, String authToken) {
        String messageId = data.getString(KEY_MESSAGE_ID);
        if (messageId == null || messageId.trim().isEmpty()) return Result.failure();

        OfflineSyncManager.DeliveryStatus status = OfflineSyncManager.executeLikeMessageWithStatus(messageId, authToken);
        if (status == OfflineSyncManager.DeliveryStatus.OK) {
            OfflineSyncManager.showToast(context, "❤️ Liked");
            return Result.success();
        }
        if (status == OfflineSyncManager.DeliveryStatus.AUTH_ERROR) {
            return Result.failure();
        }
        return getRunAttemptCount() >= MAX_ATTEMPTS ? Result.failure() : Result.retry();
    }

    private Result handleRequest(Context context, Data data, String authToken) {
        String interactionId = data.getString(KEY_INTERACTION_ID);
        String requestAction = data.getString(KEY_REQUEST_ACTION);
        if (interactionId == null || requestAction == null) return Result.failure();

        OfflineSyncManager.DeliveryStatus status = OfflineSyncManager.executeRequestActionWithStatus(
                interactionId, requestAction, authToken
        );
        if (status == OfflineSyncManager.DeliveryStatus.OK) {
            String msg = "accept".equals(requestAction) ? "Connected successfully! 💖" : "Passed for now";
            OfflineSyncManager.showToast(context, msg);
            return Result.success();
        }
        if (status == OfflineSyncManager.DeliveryStatus.AUTH_ERROR) {
            return Result.failure();
        }
        return getRunAttemptCount() >= MAX_ATTEMPTS ? Result.failure() : Result.retry();
    }

    private void showSessionExpiredNotification(Context context, String connId) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            String targetPath = (connId != null && !connId.trim().isEmpty()) ? "/login?next=" + android.net.Uri.encode("/chat/" + connId) : "/login";
            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setPackage(context.getPackageName());
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra("targetPath", targetPath);
            openIntent.setData(android.net.Uri.parse("lifepartner://" + targetPath.substring(1)));

            PendingIntent pendingIntent = PendingIntent.getActivity(
                    context,
                    0x5E5510,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_notification)
                    .setContentTitle("Session expired")
                    .setContentText("Tap to sign in and send your reply")
                    .setContentIntent(pendingIntent)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT);
            manager.notify(0x5E5510, builder.build());
        } catch (Exception e) {
            Log.w(TAG, "Failed to post session-expired notification: " + e.getMessage());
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
}
