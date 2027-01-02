package com.lifepartner.ai;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class OfflineSyncManager {
    private static final String TAG = "OfflineSyncManager";
    private static final String PREFS_NAME = "LifePartnerPrefs";
    private static final String KEY_OFFLINE_REQUESTS = "offline_pending_requests";
    private static final String KEY_OFFLINE_REPLIES = "offline_pending_replies";
    private static final String KEY_OFFLINE_LIKES = "offline_pending_likes";
    private static final String API_BASE = BuildConfig.API_BASE_URL;

    public enum DeliveryStatus {
        OK,
        AUTH_ERROR,
        RETRYABLE_ERROR
    }

    private static final Handler mainHandler = new Handler(Looper.getMainLooper());

    public static boolean isNetworkAvailable(Context context) {
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                android.net.Network activeNetwork = cm.getActiveNetwork();
                if (activeNetwork == null) return false;
                NetworkCapabilities capabilities = cm.getNetworkCapabilities(activeNetwork);
                return capabilities != null && (
                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                );
            } else {
                android.net.NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception e) {
            Log.e(TAG, "Error checking network availability: ", e);
            return false;
        }
    }

    public static void showToast(Context context, String message) {
        mainHandler.post(() -> {
            try {
                Toast.makeText(context.getApplicationContext(), message, Toast.LENGTH_SHORT).show();
            } catch (Exception ignored) {}
        });
    }

    // ==========================================
    // 1. FRIEND / INTEREST REQUEST OFFLINE QUEUE
    // ==========================================

    public static synchronized void queueOfflineRequest(Context context, String interactionId, String action) {
        if (interactionId == null || action == null) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String existingJson = prefs.getString(KEY_OFFLINE_REQUESTS, "[]");
            JSONArray array = new JSONArray(existingJson);

            JSONObject item = new JSONObject();
            item.put("interactionId", interactionId);
            item.put("action", action);
            item.put("timestamp", System.currentTimeMillis());

            array.put(item);
            prefs.edit().putString(KEY_OFFLINE_REQUESTS, array.toString()).apply();
            Log.i(TAG, "Queued offline request action: " + action + " for " + interactionId);

            String feedback = "accept".equals(action)
                    ? "Connected (will sync when online) 💖"
                    : "Passed for now (will sync when online)";
            showToast(context, feedback);
        } catch (Exception e) {
            Log.e(TAG, "Failed to queue offline request: ", e);
        }
    }

    // ==========================================
    // 2. QUICK REPLY OFFLINE QUEUE
    // ==========================================

    public static synchronized void queueOfflineReply(Context context, String connId, String text) {
        if (connId == null || text == null) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String existingJson = prefs.getString(KEY_OFFLINE_REPLIES, "[]");
            JSONArray array = new JSONArray(existingJson);

            JSONObject item = new JSONObject();
            item.put("connId", connId);
            item.put("text", text);
            item.put("idempotencyKey", java.util.UUID.randomUUID().toString());
            item.put("timestamp", System.currentTimeMillis());

            array.put(item);
            prefs.edit().putString(KEY_OFFLINE_REPLIES, array.toString()).apply();
            Log.i(TAG, "Queued offline reply for " + connId);

            showToast(context, "Reply queued (will send when online) 💬");
        } catch (Exception e) {
            Log.e(TAG, "Failed to queue offline reply: ", e);
        }
    }

    // ==========================================
    // 3. MESSAGE LIKE OFFLINE QUEUE
    // ==========================================

    public static synchronized void queueOfflineLike(Context context, String messageId) {
        if (messageId == null || messageId.trim().isEmpty()) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String existingJson = prefs.getString(KEY_OFFLINE_LIKES, "[]");
            JSONArray array = new JSONArray(existingJson);

            // Avoid duplicate like queued
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.getJSONObject(i);
                if (messageId.equals(obj.optString("messageId"))) {
                    return;
                }
            }

            JSONObject item = new JSONObject();
            item.put("messageId", messageId);
            item.put("timestamp", System.currentTimeMillis());

            array.put(item);
            prefs.edit().putString(KEY_OFFLINE_LIKES, array.toString()).apply();
            Log.i(TAG, "Queued offline like for message " + messageId);

            showToast(context, "❤️ Liked (will sync when online)");
        } catch (Exception e) {
            Log.e(TAG, "Failed to queue offline like: ", e);
        }
    }

    // ==========================================
    // 4. FLUSH ALL PENDING ACTIONS
    // ==========================================

    private static final int MAX_RETRY_ATTEMPTS = 5;

    private static void enqueueForRetry(JSONArray remaining, JSONObject item) {
        try {
            int attempts = item.optInt("retryCount", 0) + 1;
            if (attempts <= MAX_RETRY_ATTEMPTS) {
                item.put("retryCount", attempts);
                remaining.put(item);
            } else {
                Log.w(TAG, "Dropping offline action after max retries: " + item);
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not update retry counter: " + e.getMessage());
        }
    }

    public static void flushPendingActions(Context context) {
        if (!isNetworkAvailable(context)) {
            Log.d(TAG, "Cannot flush actions: network unavailable");
            return;
        }

        new Thread(() -> {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String authToken = prefs.getString("auth_token", null);
                if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) {
                    Log.d(TAG, "Cannot flush offline actions: missing auth token");
                    return;
                }

                // A. Drain Pending Requests
                drainPendingRequests(context, prefs, authToken);

                // B. Drain Pending Replies
                drainPendingReplies(context, prefs, authToken);

                // C. Drain Pending Likes
                drainPendingLikes(context, prefs, authToken);
            } catch (Exception e) {
                Log.e(TAG, "Error in flushPendingActions: ", e);
            }
        }).start();
    }

    private static synchronized void drainPendingRequests(Context context, SharedPreferences prefs, String authToken) {
        try {
            String jsonStr = prefs.getString(KEY_OFFLINE_REQUESTS, "[]");
            JSONArray array = new JSONArray(jsonStr);
            if (array.length() == 0) return;

            Log.i(TAG, "Draining " + array.length() + " offline request actions...");
            JSONArray remaining = new JSONArray();

            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                String interactionId = item.getString("interactionId");
                String action = item.getString("action");

                boolean success = executeRequestAction(interactionId, action, authToken);
                if (!success) {
                    enqueueForRetry(remaining, item);
                } else {
                    Log.i(TAG, "Successfully synced offline request action: " + action + " for " + interactionId);
                }
            }

            prefs.edit().putString(KEY_OFFLINE_REQUESTS, remaining.toString()).apply();
            if (remaining.length() < array.length()) {
                showToast(context, "Synced match request actions ✓");
            }
        } catch (Exception e) {
            Log.e(TAG, "Error draining pending requests: ", e);
        }
    }

    private static synchronized void drainPendingReplies(Context context, SharedPreferences prefs, String authToken) {
        try {
            String jsonStr = prefs.getString(KEY_OFFLINE_REPLIES, "[]");
            JSONArray array = new JSONArray(jsonStr);
            if (array.length() == 0) return;

            Log.i(TAG, "Draining " + array.length() + " offline replies...");
            JSONArray remaining = new JSONArray();

            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                String connId = item.getString("connId");
                String text = item.getString("text");
                String idempotencyKey = item.optString("idempotencyKey", null);
                if (idempotencyKey == null || idempotencyKey.trim().isEmpty()) {
                    idempotencyKey = java.util.UUID.randomUUID().toString();
                    item.put("idempotencyKey", idempotencyKey);
                }

                DeliveryStatus status = executeSendReplyWithStatus(connId, text, authToken, idempotencyKey);
                if (status == DeliveryStatus.OK) {
                    executeMarkRead(connId, authToken);
                    MainActivity.notifyNativeReplySent(connId, text);
                    Log.i(TAG, "Successfully synced offline reply for " + connId);
                } else if (status == DeliveryStatus.AUTH_ERROR) {
                    // Do not keep retrying with an expired/rejected JWT
                    Log.w(TAG, "Auth rejected queued offline reply for " + connId + ". Dropping from retry queue.");
                    showToast(context, "Session expired — please sign in to send messages");
                    break;
                } else {
                    enqueueForRetry(remaining, item);
                }
            }

            prefs.edit().putString(KEY_OFFLINE_REPLIES, remaining.toString()).apply();
            if (remaining.length() < array.length()) {
                showToast(context, "Queued replies delivered 💬");
            }
        } catch (Exception e) {
            Log.e(TAG, "Error draining pending replies: ", e);
        }
    }

    private static DeliveryStatus postApiRequest(String relativePath, String authToken, String jsonBody) {
        return postApiRequest(relativePath, authToken, jsonBody, null);
    }

    private static DeliveryStatus postApiRequest(String relativePath, String authToken, String jsonBody, String idempotencyKey) {
        HttpURLConnection conn = null;
        try {
            String cleanBase = API_BASE.endsWith("/") ? API_BASE.substring(0, API_BASE.length() - 1) : API_BASE;
            String normalizedPath = relativePath.startsWith("/") ? relativePath : "/" + relativePath;
            URL url = new URI(cleanBase + normalizedPath).toURL();
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            String authHeader = authToken.startsWith("Bearer ") ? authToken : "Bearer " + authToken;
            conn.setRequestProperty("Authorization", authHeader);
            if (idempotencyKey != null && !idempotencyKey.trim().isEmpty()) {
                conn.setRequestProperty("Idempotency-Key", idempotencyKey.trim());
            }
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            if (jsonBody != null) {
                conn.setDoOutput(true);
                byte[] input = jsonBody.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(input, 0, input.length);
                }
            } else {
                conn.setDoOutput(false);
            }

            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) {
                return DeliveryStatus.OK;
            }
            if (code == 401 || code == 403) {
                return DeliveryStatus.AUTH_ERROR;
            }
            return DeliveryStatus.RETRYABLE_ERROR;
        } catch (Exception e) {
            Log.w(TAG, "Failed POST " + relativePath + ": " + e.getMessage());
            return DeliveryStatus.RETRYABLE_ERROR;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static DeliveryStatus executeRequestActionWithStatus(String interactionId, String action, String authToken) {
        return postApiRequest("/interactions/requests/" + interactionId + "/" + action, authToken, null);
    }

    public static boolean executeRequestAction(String interactionId, String action, String authToken) {
        return executeRequestActionWithStatus(interactionId, action, authToken) == DeliveryStatus.OK;
    }

    public static DeliveryStatus executeSendReplyWithStatus(String connId, String text, String authToken) {
        return executeSendReplyWithStatus(connId, text, authToken, null);
    }

    public static DeliveryStatus executeSendReplyWithStatus(String connId, String text, String authToken, String idempotencyKey) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("text", text);
            if (idempotencyKey != null && !idempotencyKey.trim().isEmpty()) {
                payload.put("clientMessageId", idempotencyKey.trim());
            }
            return postApiRequest("/messages/" + connId + "/send", authToken, payload.toString(), idempotencyKey);
        } catch (Exception e) {
            Log.w(TAG, "Failed to serialize reply payload: " + e.getMessage());
            return DeliveryStatus.RETRYABLE_ERROR;
        }
    }

    public static boolean executeSendReply(String connId, String text, String authToken) {
        return executeSendReplyWithStatus(connId, text, authToken) == DeliveryStatus.OK;
    }

    public static boolean executeMarkRead(String connId, String authToken) {
        if (connId == null || connId.trim().isEmpty() || authToken == null || authToken.trim().isEmpty()) {
            return false;
        }
        return postApiRequest("/messages/" + connId.trim() + "/read", authToken, null) == DeliveryStatus.OK;
    }

    private static synchronized void drainPendingLikes(Context context, SharedPreferences prefs, String authToken) {
        try {
            String jsonStr = prefs.getString(KEY_OFFLINE_LIKES, "[]");
            JSONArray array = new JSONArray(jsonStr);
            if (array.length() == 0) return;

            Log.i(TAG, "Draining " + array.length() + " offline likes...");
            JSONArray remaining = new JSONArray();

            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                String messageId = item.getString("messageId");

                boolean success = executeLikeMessage(messageId, authToken);
                if (!success) {
                    enqueueForRetry(remaining, item);
                } else {
                    Log.i(TAG, "Successfully synced offline like for " + messageId);
                }
            }

            prefs.edit().putString(KEY_OFFLINE_LIKES, remaining.toString()).apply();
            if (remaining.length() < array.length()) {
                showToast(context, "Queued likes synced ❤️");
            }
        } catch (Exception e) {
            Log.e(TAG, "Error draining pending likes: ", e);
        }
    }

    public static DeliveryStatus executeLikeMessageWithStatus(String messageId, String authToken) {
        return postApiRequest("/messages/" + messageId + "/like", authToken, null);
    }

    public static boolean executeLikeMessage(String messageId, String authToken) {
        return executeLikeMessageWithStatus(messageId, authToken) == DeliveryStatus.OK;
    }
}
