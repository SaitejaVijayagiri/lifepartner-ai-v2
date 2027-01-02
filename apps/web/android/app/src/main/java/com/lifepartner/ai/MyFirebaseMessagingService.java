package com.lifepartner.ai;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.graphics.drawable.IconCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

public class MyFirebaseMessagingService extends FirebaseMessagingService {

    private static final String TAG = "FCMService";
    private static final String API_BASE = BuildConfig.API_BASE_URL;

    /**
     * Produces a deterministic, strictly positive notification/request ID (avoids Math.abs(Integer.MIN_VALUE) < 0).
     */
    public static int safeNotificationId(String key) {
        if (key == null || key.trim().isEmpty()) {
            return (int) (System.currentTimeMillis() & 0x7fffffff);
        }
        int id = key.trim().toLowerCase().hashCode() & 0x7fffffff;
        return id == 0 ? 1 : id;
    }

    public static void clearMessageHistory(Context context, String connId) {
        if (context == null || connId == null) return;
        String cleanConnId = connId.trim().toLowerCase();
        context.getSharedPreferences("LifePartnerPrefs", Context.MODE_PRIVATE)
                .edit()
                .remove("chat_msg_history_" + connId)
                .remove("chat_msg_history_" + cleanConnId)
                .apply();
    }

    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        Log.d(TAG, "New FCM Token: " + token);

        SharedPreferences prefs = getSharedPreferences("LifePartnerPrefs", Context.MODE_PRIVATE);
        prefs.edit().putString("fcm_token", token).apply();

        String authToken = prefs.getString("auth_token", null);
        if (authToken != null && !authToken.trim().isEmpty() && !authToken.equalsIgnoreCase("null")) {
            sendTokenToBackend(token, authToken);
        }
    }

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);

        // Hold a temporary WakeLock for 5 seconds to guarantee CPU stays awake during background notification construction
        android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
        android.os.PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            wakeLock = pm.newWakeLock(
                    android.os.PowerManager.PARTIAL_WAKE_LOCK,
                    "LifePartner:FCMWakeLock"
            );
            wakeLock.acquire(5000);
        }

        try {
            SharedPreferences prefs = getSharedPreferences("LifePartnerPrefs", MODE_PRIVATE);
            boolean isPushDisabled = prefs.getBoolean("push_disabled", false);
            if (isPushDisabled) {
                Log.i("FCM", "Push notifications are disabled by the user. Ignoring.");
                return;
            }

            String title = "LifePartner AI";
            String body = "You have a new message";
            String senderPhotoUrl = null;
            String connId = null;
            String type = null;
            String bannerUrl = null;
            String campaignNotificationId = null;

            Map<String, String> data = remoteMessage.getData();
            String messageId = null;
            if (data != null && data.size() > 0) {
                type = data.get("type");
                bannerUrl = data.get("bannerUrl");
                campaignNotificationId = data.get("notificationId");

                String extractedSenderName = data.get("senderName");
                String dataTitle = data.get("title");

                if ("request".equals(type)) {
                    if (dataTitle != null && !dataTitle.isEmpty()) {
                        title = dataTitle;
                    } else if (extractedSenderName != null && !extractedSenderName.isEmpty()) {
                        title = extractedSenderName + " sent you an Interest Request! 💖";
                    } else {
                        title = "New Interest Request! 💖";
                    }
                } else if ("incoming_call".equals(type)) {
                    String callerName = data.get("callerName");
                    if (callerName == null || callerName.trim().isEmpty()) callerName = extractedSenderName;
                    String callType = data.get("callType");
                    String callKind = "audio".equalsIgnoreCase(callType) ? "Voice Call" : "Video Call";
                    String icon = "audio".equalsIgnoreCase(callType) ? "📞" : "📹";
                    if (callerName != null && !callerName.trim().isEmpty() && !callerName.equals("A User")) {
                        title = icon + " " + callerName + " is calling (" + callKind + ")";
                        body = callerName + " is calling you on LifePartner AI. Tap to answer!";
                    } else if (dataTitle != null && !dataTitle.isEmpty()) {
                        title = dataTitle;
                    } else {
                        title = icon + " Incoming " + callKind;
                    }
                } else if ("match".equals(type)) {
                    if (dataTitle != null && !dataTitle.isEmpty()) {
                        title = dataTitle;
                    } else if (extractedSenderName != null && !extractedSenderName.isEmpty()) {
                        title = "💖 You & " + extractedSenderName + " are Connected!";
                    } else {
                        title = "💖 Request Accepted! You are Connected!";
                    }
                } else {
                    if (extractedSenderName != null && !extractedSenderName.isEmpty()) {
                        title = extractedSenderName;
                    } else if (dataTitle != null && !dataTitle.isEmpty()) {
                        title = dataTitle;
                    }
                }
                
                String dataBody = data.get("body");
                if (dataBody != null && !dataBody.isEmpty()) {
                    body = dataBody;
                } else if (data.get("message") != null && !data.get("message").isEmpty()) {
                    body = data.get("message");
                } else if (data.get("text") != null && !data.get("text").isEmpty()) {
                    body = data.get("text");
                } else if (extractedSenderName != null && !extractedSenderName.isEmpty()) {
                    body = "Sent you a message 💬";
                }

                // Extract sender photo — fallback chain with proxying and SVG handling
                String rawPhoto = data.get("senderPhoto");
                if (rawPhoto == null || rawPhoto.isEmpty()) rawPhoto = data.get("fromUserPhoto");
                if (rawPhoto == null || rawPhoto.isEmpty()) rawPhoto = data.get("avatarUrl");
                if (rawPhoto == null || rawPhoto.isEmpty()) rawPhoto = data.get("photo");

                if (rawPhoto != null && !rawPhoto.trim().isEmpty()) {
                    rawPhoto = rawPhoto.trim();
                    if (rawPhoto.contains("dicebear.com") || rawPhoto.endsWith(".svg") || rawPhoto.contains(".svg?")) {
                        try {
                            String nameSeed = extractedSenderName != null ? extractedSenderName : title;
                            senderPhotoUrl = "https://ui-avatars.com/api/?name=" + java.net.URLEncoder.encode(nameSeed, "UTF-8") + "&background=6366f1&color=fff&size=256&format=png";
                        } catch (Exception e) {
                            senderPhotoUrl = rawPhoto;
                        }
                    } else if (rawPhoto.contains("supabase.co/storage")) {
                        String base = API_BASE.endsWith("/") ? API_BASE.substring(0, API_BASE.length() - 1) : API_BASE;
                        try {
                            senderPhotoUrl = base + "/photo?url=" + java.net.URLEncoder.encode(rawPhoto, "UTF-8");
                        } catch (Exception e) {
                            senderPhotoUrl = rawPhoto;
                        }
                    } else if (rawPhoto.startsWith("/")) {
                        String base = API_BASE.endsWith("/") ? API_BASE.substring(0, API_BASE.length() - 1) : API_BASE;
                        senderPhotoUrl = base + rawPhoto;
                    } else {
                        senderPhotoUrl = rawPhoto;
                    }
                }

                connId = data.get("senderId");
                if (connId == null || connId.trim().isEmpty()) connId = data.get("connId");
                if (connId == null || connId.trim().isEmpty()) connId = data.get("from");
                if (connId == null || connId.trim().isEmpty()) connId = data.get("fromUserId");
                messageId = data.get("messageId");

                // Suppress push notification if the user is currently in the app and actively chatting with this sender
                String activeChatId = MainActivity.activeChatPartnerId != null ? MainActivity.activeChatPartnerId : prefs.getString("active_chat_id", null);
                if (activeChatId != null && !activeChatId.trim().isEmpty() && !activeChatId.equalsIgnoreCase("null") && connId != null && !connId.trim().isEmpty()) {
                    String cleanActive = activeChatId.trim().toLowerCase();
                    String cleanConn = connId.trim().toLowerCase();
                    if (cleanActive.equals(cleanConn) || cleanActive.contains(cleanConn) || cleanConn.contains(cleanActive)) {
                        Log.i("FCM", "User is currently active in chat with " + connId + ". Suppressing push notification completely.");
                        return;
                    }
                }
            }

            if (remoteMessage.getNotification() != null) {
                if (title.equals("LifePartner AI") && remoteMessage.getNotification().getTitle() != null)
                    title = remoteMessage.getNotification().getTitle();
                if (body.equals("You have a new message") && remoteMessage.getNotification().getBody() != null)
                    body = remoteMessage.getNotification().getBody();
            }

            // Fetch large icon with 3.5s network timeout and circular crop
            Bitmap largeIcon = null;
            if (senderPhotoUrl != null && !senderPhotoUrl.isEmpty()) {
                Bitmap rawIcon = getBitmapFromURL(senderPhotoUrl);
                if (rawIcon != null) {
                    largeIcon = getCircularBitmap(rawIcon);
                }
            }
            
            // Fallback to local app launcher icon instantly (0ms) when offline without hanging
            if (largeIcon == null) {
                try {
                    largeIcon = BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);
                } catch (Exception ignored) {}
            }

            // Fetch banner image if present
            Bitmap bannerBitmap = null;
            if (bannerUrl != null && !bannerUrl.isEmpty()) {
                bannerUrl = bannerUrl.trim();
                if (bannerUrl.startsWith("/")) {
                    bannerUrl = "https://lifepartnerai.in" + bannerUrl;
                }
                bannerBitmap = getBitmapFromURL(bannerUrl);
            }

            showNotification(title, body, largeIcon, connId, messageId, type, bannerBitmap, campaignNotificationId, data);
        } catch (Exception e) {
            Log.e(TAG, "Error in onMessageReceived: ", e);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {}
            }
        }
    }

    public static Bitmap getCircularBitmap(Bitmap bitmap) {
        if (bitmap == null) return null;
        try {
            int width = bitmap.getWidth();
            int height = bitmap.getHeight();
            int minEdge = Math.min(width, height);

            Bitmap output = Bitmap.createBitmap(minEdge, minEdge, Bitmap.Config.ARGB_8888);
            android.graphics.Canvas canvas = new android.graphics.Canvas(output);

            final int color = 0xff424242;
            final android.graphics.Paint paint = new android.graphics.Paint();
            final android.graphics.Rect srcRect = new android.graphics.Rect((width - minEdge) / 2, (height - minEdge) / 2, (width + minEdge) / 2, (height + minEdge) / 2);
            final android.graphics.Rect destRect = new android.graphics.Rect(0, 0, minEdge, minEdge);
            final android.graphics.RectF rectF = new android.graphics.RectF(destRect);

            paint.setAntiAlias(true);
            canvas.drawARGB(0, 0, 0, 0);
            paint.setColor(color);
            canvas.drawOval(rectF, paint);

            paint.setXfermode(new android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.SRC_IN));
            canvas.drawBitmap(bitmap, srcRect, destRect, paint);
            return output;
        } catch (Exception e) {
            return bitmap;
        }
    }

    private Bitmap getBitmapFromURL(String src) {
        try {
            int redirectLimit = 3;
            String currentUrl = src;
            HttpURLConnection connection = null;
            
            while (redirectLimit-- > 0) {
                URL url = new URI(currentUrl).toURL();
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(3500); // 3.5s timeout for mobile data
                connection.setReadTimeout(3500);
                connection.setInstanceFollowRedirects(true);
                
                int status = connection.getResponseCode();
                if (status == HttpURLConnection.HTTP_MOVED_TEMP || 
                    status == HttpURLConnection.HTTP_MOVED_PERM || 
                    status == 307 || status == 308) {
                    
                    String newUrl = connection.getHeaderField("Location");
                    if (newUrl != null) {
                        currentUrl = newUrl;
                        connection.disconnect();
                        continue;
                    }
                }
                break;
            }
            
            if (connection == null) return null;
            InputStream input = connection.getInputStream();
            Bitmap bitmap = BitmapFactory.decodeStream(input);
            connection.disconnect();
            return bitmap;
        } catch (Exception e) {
            Log.e(TAG, "Failed to download image: " + src, e);
            return null;
        }
    }

    private void showNotification(
            String title, 
            String body, 
            Bitmap largeIcon, 
            String connId, 
            String messageId, 
            String type, 
            Bitmap bannerBitmap, 
            String campaignNotificationId,
            Map<String, String> data
    ) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        String CHANNEL_ID = "lifepartner_chat";
        String interactionId = (data != null) ? data.get("interactionId") : null;
        if (interactionId == null && data != null && "request".equals(type)) {
            interactionId = data.get("id");
            if (interactionId == null) interactionId = data.get("fromUserId");
            if (interactionId == null) interactionId = data.get("from");
        }

        boolean isChatMessage = "message".equals(type) || "chat".equals(type) || 
                (connId != null && !"incoming_call".equals(type) && !"request".equals(type) && !"witty_reengagement".equals(type));

        // Compute notificationId once at method level so all places use the same value.
        // For chat messages from the same sender, always use the EXACT same stable ID
        // so new messages from that user group and stack inside the same notification instead of fragmenting!
        int notificationId = (isChatMessage && connId != null && !connId.trim().isEmpty())
            ? safeNotificationId(connId)
            : ((interactionId != null && !interactionId.isEmpty())
                ? safeNotificationId(interactionId)
                : ((connId != null)
                    ? safeNotificationId(connId)
                    : ((campaignNotificationId != null) ? safeNotificationId(campaignNotificationId) : safeNotificationId(null))));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    "lifepartner_chat",
                    "Chat Messages",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Direct messages and match alerts");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{100, 200, 300, 400, 500});
            channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);

            android.media.AudioAttributes audioAttributes = new android.media.AudioAttributes.Builder()
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .build();
            channel.setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI, audioAttributes);

            manager.createNotificationChannel(channel);

            // Create fallback alias channel for backend compatibility
            NotificationChannel aliasChannel = new NotificationChannel(
                    "chat_messages",
                    "Chat Messages",
                    NotificationManager.IMPORTANCE_HIGH
            );
            aliasChannel.setDescription("Direct messages and match alerts");
            aliasChannel.enableVibration(true);
            aliasChannel.setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI, audioAttributes);
            aliasChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(aliasChannel);
        }

        // 1. MNC-grade Open-App Intent: Strictly explicit, never delegates to external Chrome
        Intent intent = new Intent(this, MainActivity.class);
        intent.setPackage(getPackageName());
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        
        String internalPath;
        String customUrl = (data != null) ? data.get("url") : null;
        if (customUrl != null && !customUrl.trim().isEmpty()) {
            if (customUrl.startsWith("http")) {
                try {
                    java.net.URI u = new java.net.URI(customUrl);
                    internalPath = u.getPath() + (u.getQuery() != null ? "?" + u.getQuery() : "");
                } catch (Exception e) {
                    internalPath = customUrl;
                }
            } else {
                internalPath = customUrl.startsWith("/") ? customUrl : "/" + customUrl;
            }
        } else if (connId != null && !"request".equals(type) && !"witty_reengagement".equals(type)) {
            String partnerName = (data != null && data.get("senderName") != null) ? data.get("senderName") : title;
            String partnerPhoto = (data != null && data.get("senderPhoto") != null) ? data.get("senderPhoto") : "";
            internalPath = "/chat/" + connId + "?partnerName=" + android.net.Uri.encode(partnerName) + "&partnerPhoto=" + android.net.Uri.encode(partnerPhoto) + "&name=" + android.net.Uri.encode(partnerName) + "&photo=" + android.net.Uri.encode(partnerPhoto);
        } else if ("request".equals(type)) {
            internalPath = "/dashboard?tab=requests";
        } else {
            internalPath = "/dashboard?tab=matches";
        }

        if (campaignNotificationId != null) {
            internalPath += (internalPath.contains("?") ? "&" : "?") + "notificationId=" + campaignNotificationId + "&action=notification_body";
        }

        intent.putExtra("targetPath", internalPath);
        // Use custom internal scheme "lifepartner://" which is strictly bound to MainActivity and never hijacked by Chrome
        String customSchemeUri = "lifepartner://" + (internalPath.startsWith("/") ? internalPath.substring(1) : internalPath);
        intent.setData(android.net.Uri.parse(customSchemeUri));

        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 
                notificationId, 
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        SharedPreferences prefs = getSharedPreferences("LifePartnerPrefs", MODE_PRIVATE);
        boolean hidePreview = prefs.getBoolean("hide_message_preview", false);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, "lifepartner_chat")
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(hidePreview ? NotificationCompat.VISIBILITY_PRIVATE : NotificationCompat.VISIBILITY_PUBLIC)
                .setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI)
                .setVibrate(new long[]{100, 200, 300, 400, 500})
                .setContentIntent(pendingIntent);

        if (hidePreview) {
            NotificationCompat.Builder publicBuilder = new NotificationCompat.Builder(this, "lifepartner_chat")
                    .setSmallIcon(R.drawable.ic_stat_notification)
                    .setContentTitle("LifePartner AI")
                    .setContentText(isChatMessage ? "New message" : "New notification");
            builder.setPublicVersion(publicBuilder.build());
        }

        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon);
        }

        String senderDetails = (data != null) ? data.get("senderDetails") : null;
        if (senderDetails != null && !senderDetails.trim().isEmpty()) {
            builder.setSubText(senderDetails);
        }

        if (isChatMessage && connId != null) {
            String groupKey = "chat_" + connId.trim().toLowerCase();
            builder.setGroup(groupKey);
            builder.setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY);

            // WhatsApp-style conversation message history per partner stored as JSONArray
            // so multi-line messages and '|' characters never corrupt stacked bubbles.
            String historyKey = "chat_msg_history_" + connId.trim().toLowerCase();
            String rawHistory = prefs.getString(historyKey, "");
            long now = System.currentTimeMillis();

            org.json.JSONArray historyArray = new org.json.JSONArray();
            if (rawHistory != null && !rawHistory.trim().isEmpty()) {
                if (rawHistory.trim().startsWith("[")) {
                    try {
                        historyArray = new org.json.JSONArray(rawHistory);
                    } catch (Exception ignored) {
                        historyArray = new org.json.JSONArray();
                    }
                } else {
                    // Migrate legacy "\n"/"|" format gracefully
                    for (String legacyLine : rawHistory.split("\n")) {
                        if (legacyLine == null || legacyLine.trim().isEmpty()) continue;
                        int sep = legacyLine.indexOf("|");
                        try {
                            org.json.JSONObject obj = new org.json.JSONObject();
                            if (sep != -1) {
                                obj.put("ts", Long.parseLong(legacyLine.substring(0, sep)));
                                obj.put("text", legacyLine.substring(sep + 1));
                            } else {
                                obj.put("ts", now);
                                obj.put("text", legacyLine);
                            }
                            historyArray.put(obj);
                        } catch (Exception ignored) {}
                    }
                }
            }

            try {
                org.json.JSONObject entry = new org.json.JSONObject();
                entry.put("ts", now);
                entry.put("text", body);
                historyArray.put(entry);
            } catch (Exception ignored) {}

            // Retain up to 7 recent messages for conversation view
            org.json.JSONArray trimmedHistory = new org.json.JSONArray();
            int startIdx = Math.max(0, historyArray.length() - 7);
            for (int i = startIdx; i < historyArray.length(); i++) {
                org.json.JSONObject item = historyArray.optJSONObject(i);
                if (item != null) trimmedHistory.put(item);
            }
            prefs.edit().putString(historyKey, trimmedHistory.toString()).apply();

            Person userPerson = new Person.Builder()
                    .setName("Me")
                    .setKey("me")
                    .build();

            Person.Builder senderPersonBuilder = new Person.Builder()
                    .setName(title)
                    .setKey(connId);
            if (largeIcon != null) {
                senderPersonBuilder.setIcon(IconCompat.createWithBitmap(largeIcon));
            }
            Person senderPerson = senderPersonBuilder.build();

            NotificationCompat.MessagingStyle messagingStyle = new NotificationCompat.MessagingStyle(userPerson)
                    .setConversationTitle(null);

            for (int i = 0; i < trimmedHistory.length(); i++) {
                org.json.JSONObject item = trimmedHistory.optJSONObject(i);
                if (item == null) continue;
                long ts = item.optLong("ts", now);
                String msgText = item.optString("text", "");
                if (!msgText.isEmpty()) {
                    messagingStyle.addMessage(msgText, ts, senderPerson);
                }
            }
            builder.setStyle(messagingStyle);
        } else if (bannerBitmap != null) {
            builder.setStyle(new NotificationCompat.BigPictureStyle()
                    .bigPicture(bannerBitmap)
                    .bigLargeIcon((Bitmap) null)); // Hide large icon in expanded view
        } else {
            NotificationCompat.BigTextStyle bigTextStyle = new NotificationCompat.BigTextStyle()
                    .bigText(body);
            if (senderDetails != null && !senderDetails.trim().isEmpty()) {
                bigTextStyle.setSummaryText(senderDetails);
            }
            builder.setStyle(bigTextStyle);
        }

        // 2. Setup Witty Campaign Action Buttons
        if ("witty_reengagement".equals(type) && campaignNotificationId != null) {
            // Button 1: Swipe Matches 🔍
            String matchesPath = "/dashboard?tab=matches&notificationId=" + campaignNotificationId + "&action=find_matches";
            Intent matchesIntent = new Intent(this, MainActivity.class);
            matchesIntent.setPackage(getPackageName());
            matchesIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            matchesIntent.putExtra("targetPath", matchesPath);
            matchesIntent.setData(android.net.Uri.parse("lifepartner://" + matchesPath.substring(1)));
            PendingIntent matchesPendingIntent = PendingIntent.getActivity(
                    this,
                    campaignNotificationId.hashCode() + 1,
                    matchesIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "Swipe Matches 🔍", matchesPendingIntent);

            // Button 2: Ask Love Guru 🤖
            String guruPath = "/dashboard?tab=matches&openGuru=true&notificationId=" + campaignNotificationId + "&action=love_guru";
            Intent guruIntent = new Intent(this, MainActivity.class);
            guruIntent.setPackage(getPackageName());
            guruIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            guruIntent.putExtra("targetPath", guruPath);
            guruIntent.setData(android.net.Uri.parse("lifepartner://" + guruPath.substring(1)));
            PendingIntent guruPendingIntent = PendingIntent.getActivity(
                    this,
                    campaignNotificationId.hashCode() + 2,
                    guruIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "Ask Love Guru 🤖", guruPendingIntent);
        }

        // 2. Setup "Accept" & "Decline" Actions for Friend / Match Requests
        if (interactionId != null && !interactionId.isEmpty() && ("request".equals(type) || (data != null && data.containsKey("interactionId")))) {
            // Accept Action
            Intent acceptIntent = new Intent(this, NotificationRequestReceiver.class);
            acceptIntent.setAction("com.lifepartner.ai.ACTION_ACCEPT_REQUEST");
            acceptIntent.putExtra("interactionId", interactionId);
            acceptIntent.putExtra("action", "accept");
            acceptIntent.putExtra("notificationId", notificationId);

            PendingIntent acceptPendingIntent = PendingIntent.getBroadcast(
                    this,
                    interactionId.hashCode() + 10,
                    acceptIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "Connect 💖", acceptPendingIntent);

            // Decline Action
            Intent declineIntent = new Intent(this, NotificationRequestReceiver.class);
            declineIntent.setAction("com.lifepartner.ai.ACTION_DECLINE_REQUEST");
            declineIntent.putExtra("interactionId", interactionId);
            declineIntent.putExtra("action", "decline");
            declineIntent.putExtra("notificationId", notificationId);

            PendingIntent declinePendingIntent = PendingIntent.getBroadcast(
                    this,
                    interactionId.hashCode() + 20,
                    declineIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "Not Now", declinePendingIntent);
        }

        // Setup "Answer" Action for Incoming Calls
        if ("incoming_call".equals(type)) {
            String callerId = (data != null) ? data.get("callerId") : null;
            if (callerId == null || callerId.isEmpty()) callerId = connId;
            String callerName = (data != null) ? data.get("callerName") : null;
            if (callerName == null || callerName.isEmpty()) callerName = title;
            String callType = (data != null) ? data.get("callType") : "video";
            if (callType == null || callType.isEmpty()) callType = "video";

            try {
                String encodedName = java.net.URLEncoder.encode(callerName, "UTF-8");
                String answerPath = "/chat/" + callerId + "?action=answer_call&callType=" + callType + "&callerId=" + callerId + "&callerName=" + encodedName;

                Intent answerIntent = new Intent(this, MainActivity.class);
                answerIntent.setPackage(getPackageName());
                answerIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                answerIntent.putExtra("targetPath", answerPath);
                answerIntent.setData(android.net.Uri.parse("lifepartner://" + answerPath.substring(1)));

                PendingIntent answerPendingIntent = PendingIntent.getActivity(
                        this,
                        notificationId + 30,
                        answerIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                builder.addAction(R.drawable.ic_stat_notification, "Answer 📞", answerPendingIntent);
            } catch (Exception e) {
                Log.e(TAG, "Failed to create answer call action: ", e);
            }
        }

        // Setup "Chat Now 💬" Action for Accepted Connection / Match
        if ("match".equals(type)) {
            String partnerId = connId != null ? connId : (data != null ? (data.get("partnerId") != null ? data.get("partnerId") : data.get("fromUserId")) : null);
            if (partnerId != null && !partnerId.isEmpty()) {
                String chatPath = "/chat/" + partnerId;
                Intent chatIntent = new Intent(this, MainActivity.class);
                chatIntent.setPackage(getPackageName());
                chatIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                chatIntent.putExtra("targetPath", chatPath);
                chatIntent.setData(android.net.Uri.parse("lifepartner://" + chatPath.substring(1)));

                PendingIntent chatPendingIntent = PendingIntent.getActivity(
                        this,
                        notificationId + 40,
                        chatIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                builder.addAction(R.drawable.ic_stat_notification, "Chat Now 💬", chatPendingIntent);
            }
        }

        // 3. Setup "Quick Reply" Action if this is a chat message (connId exists, non-match/call/request)
        if (connId != null && !connId.isEmpty() && !"incoming_call".equals(type) && !"request".equals(type) && !"witty_reengagement".equals(type) && !"match".equals(type)) {
            RemoteInput remoteInput = new RemoteInput.Builder("key_text_reply")
                    .setLabel("Type your reply...")
                    .build();

            Intent replyIntent = new Intent(this, NotificationReplyReceiver.class);
            replyIntent.setPackage(getPackageName());
            replyIntent.setAction("com.lifepartner.ai.ACTION_REPLY");
            replyIntent.putExtra("connId", connId);
            replyIntent.putExtra("senderName", title);
            replyIntent.putExtra("notificationId", notificationId);
            
            PendingIntent replyPendingIntent = PendingIntent.getBroadcast(
                    this,
                    safeNotificationId("reply_" + connId),
                    replyIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE
            );

            NotificationCompat.Action action = new NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_send,
                    "Reply 💬",
                    replyPendingIntent)
                    .addRemoteInput(remoteInput)
                    .build();

            builder.addAction(action);
        }

        // 3. Setup "Like" Action if messageId exists on chat notifications
        if (messageId != null && !messageId.isEmpty() && !"match".equals(type)) {
            Intent likeIntent = new Intent(this, NotificationLikeReceiver.class);
            likeIntent.setAction("com.lifepartner.ai.ACTION_LIKE");
            likeIntent.putExtra("messageId", messageId);
            likeIntent.putExtra("notificationId", notificationId); // use method-level var
            likeIntent.putExtra("senderId", connId);

            PendingIntent likePendingIntent = PendingIntent.getBroadcast(
                    this,
                    safeNotificationId("like_" + messageId),
                    likeIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Action likeAction = new NotificationCompat.Action.Builder(
                    0, // No icon
                    "❤️ Like",
                    likePendingIntent)
                    .build();

            builder.addAction(likeAction);
        }

        // Use method-level notificationId (same value used in Like intent above)
        manager.notify(notificationId, builder.build());

        // WhatsApp-style Group Summary: Bundles messages for this sender into a single conversation stack
        if (isChatMessage && connId != null) {
            String groupKey = "chat_" + connId.trim().toLowerCase();
            NotificationCompat.Builder summaryBuilder = new NotificationCompat.Builder(this, "lifepartner_chat")
                    .setSmallIcon(R.drawable.ic_stat_notification)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setContentIntent(pendingIntent)
                    .setStyle(new NotificationCompat.InboxStyle().setSummaryText(title))
                    .setGroup(groupKey)
                    .setGroupSummary(true)
                    .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                    .setAutoCancel(true);
            manager.notify(safeNotificationId(groupKey), summaryBuilder.build());
        }
    }

    private void sendTokenToBackend(final String token, final String authToken) {
        if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) return;
        new Thread(() -> {
            try {
                String cleanBase = API_BASE.endsWith("/") ? API_BASE.substring(0, API_BASE.length() - 1) : API_BASE;
                URL url = new URI(cleanBase + "/notifications/register").toURL();
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json");
                String authHeader = authToken.startsWith("Bearer ") ? authToken : "Bearer " + authToken;
                conn.setRequestProperty("Authorization", authHeader);
                conn.setDoOutput(true);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);

                org.json.JSONObject payloadObj = new org.json.JSONObject();
                payloadObj.put("token", token);
                payloadObj.put("platform", "android");
                byte[] input = payloadObj.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(input, 0, input.length);
                }

                conn.getResponseCode();
                conn.disconnect();
            } catch (Exception e) {
                Log.e(TAG, "Failed to send token to backend: " + e.getMessage());
            }
        }).start();
    }

    public static void registerTokenWithBackend(Context context, String authToken) {
        if (authToken == null || authToken.trim().isEmpty() || authToken.equalsIgnoreCase("null")) {
            Log.w(TAG, "registerTokenWithBackend: Skipped because authToken is invalid or empty.");
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences("LifePartnerPrefs", Context.MODE_PRIVATE);
        
        if (prefs.getBoolean("push_disabled", false)) {
            return; // Abort, user disabled pushes permanently
        }

        prefs.edit().putString("auth_token", authToken).apply();

        com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken()
            .addOnSuccessListener(token -> {
                if (token == null || token.isEmpty()) return;
                prefs.edit().putString("fcm_token", token).apply();
                new Thread(() -> {
                    try {
                        String cleanBase = API_BASE.endsWith("/") ? API_BASE.substring(0, API_BASE.length() - 1) : API_BASE;
                        URL url = new URI(cleanBase + "/notifications/register").toURL();
                        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                        conn.setRequestMethod("POST");
                        conn.setRequestProperty("Content-Type", "application/json");
                        String authHeader = authToken.startsWith("Bearer ") ? authToken : "Bearer " + authToken;
                        conn.setRequestProperty("Authorization", authHeader);
                        conn.setDoOutput(true);
                        conn.setConnectTimeout(10000);
                        org.json.JSONObject payloadObj2 = new org.json.JSONObject();
                        payloadObj2.put("token", token);
                        payloadObj2.put("platform", "android");
                        String payload = payloadObj2.toString();
                        byte[] input = payload.getBytes(StandardCharsets.UTF_8);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(input, 0, input.length);
                        }
                        int responseCode = conn.getResponseCode();
                        Log.d(TAG, "Token registration response: " + responseCode);
                        conn.disconnect();
                    } catch (Exception e) {
                        Log.e(TAG, "Failed to send FCM token to backend: ", e);
                    }
                }).start();
            }).addOnFailureListener(e -> {
                Log.e(TAG, "Failed to retrieve FCM token from Firebase: ", e);
            });
    }
}
