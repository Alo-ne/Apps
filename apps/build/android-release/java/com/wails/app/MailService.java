package com.wails.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

public class MailService extends Service {
    private static final String EMAILS = "mail";
    private static final String WAITING = "waiting";
    static final int UPDATE_READY = 2;

    static {
        System.loadLibrary("wails");
    }

    private PowerManager.WakeLock awake;

    private static native byte[] waitForEmails(String home, String secret);

    static void start(Activity activity) {
        SharedPreferences preferences = activity.getPreferences(Context.MODE_PRIVATE);
        if (!preferences.getBoolean("asked", false)) {
            activity.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 0);
            activity.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + activity.getPackageName())));
            preferences.edit().putBoolean("asked", true).apply();
        }
        activity.startForegroundService(new Intent(activity, MailService.class));
    }

    @Override
    public void onCreate() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(EMAILS, "New mail", NotificationManager.IMPORTANCE_HIGH));
        manager.createNotificationChannel(new NotificationChannel(WAITING, "Checking for mail", NotificationManager.IMPORTANCE_MIN));
        startForeground(1, new Notification.Builder(this, WAITING)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentTitle("Checking for mail")
                .build());
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alone:mail");
        awake.acquire();
        new Thread(this::watch).start();
        new Thread(new MailUpdater(this)::watch).start();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && intent.hasExtra(Intent.EXTRA_INTENT)) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (MailUpdater.isAppOpen()) {
                startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } else {
                askToUpdate(confirm);
            }
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void askToUpdate(Intent confirm) {
        getSystemService(NotificationManager.class).notify(UPDATE_READY, new Notification.Builder(this, EMAILS)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("A new version is ready")
                .setContentText("Tap to update")
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(this, 1, confirm, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .build());
    }

    private void watch() {
        while (true) {
            try {
                check();
            } catch (Exception e) {
                Log.e("MailService", "check failed", e);
                SystemClock.sleep(TimeUnit.SECONDS.toMillis(30));
            }
        }
    }

    private void check() throws Exception {
        String secret = EncryptedSharedPreferences.create(this, "wails_secure",
                new MasterKey.Builder(this).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM).getString("store", "");
        JSONArray emails = new JSONArray(new String(waitForEmails(getFilesDir().getPath(), secret), StandardCharsets.UTF_8));
        for (int i = 0; i < emails.length(); i++) {
            show(emails.getJSONObject(i));
        }
    }

    private void show(JSONObject email) throws Exception {
        getSystemService(NotificationManager.class).notify(email.toString().hashCode(), new Notification.Builder(this, EMAILS)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentTitle(email.getString("from"))
                .setContentText(email.getString("subject"))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .build());
    }
}
