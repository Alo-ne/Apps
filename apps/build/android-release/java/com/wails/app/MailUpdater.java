package com.wails.app;

import android.app.ActivityManager;
import android.app.ActivityManager.RunningAppProcessInfo;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.os.FileUtils;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.net.URLConnection;
import java.util.concurrent.TimeUnit;

class MailUpdater {
    private static final String RELEASE = "https://github.com/Alo-ne/Apps/releases/latest/download/";
    private static final long CHECK_EVERY = TimeUnit.HOURS.toMillis(1);

    private final Context context;

    private boolean isTapped;

    MailUpdater(Context context) {
        this.context = context;
    }

    private static native boolean waitForTap(long milliseconds, boolean hasFailed);

    void watch() {
        while (true) {
            long nextCheck = CHECK_EVERY;
            boolean hasFailed = false;
            try {
                if (update()) {
                    nextCheck = TimeUnit.DAYS.toMillis(1);
                }
            } catch (Exception e) {
                Log.e("MailUpdater", "update failed", e);
                hasFailed = true;
            }
            isTapped = waitForTap(nextCheck, hasFailed);
        }
    }

    private boolean update() throws Exception {
        String version = latestVersion();
        String installed = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
        if (version.equals(installed)) {
            return false;
        }
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo unfinished : installer.getMySessions()) {
            if (!isTapped && System.currentTimeMillis() - unfinished.getCreatedMillis() < CHECK_EVERY) {
                return false;
            }
            installer.abandonSession(unfinished.getSessionId());
            context.getSystemService(NotificationManager.class).cancel(MailService.UPDATE_READY);
        }
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        try (PackageInstaller.Session session = installer.openSession(installer.createSession(params))) {
            try (InputStream apk = open("AloneMail.apk"); OutputStream target = session.openWrite("AloneMail", 0, -1)) {
                FileUtils.copy(apk, target);
                session.fsync(target);
            }
            while (!isTapped && isAppOpen()) {
                isTapped = waitForTap(TimeUnit.MINUTES.toMillis(1), false);
            }
            session.commit(PendingIntent.getForegroundService(context, 0, new Intent(context, MailService.class), PendingIntent.FLAG_MUTABLE).getIntentSender());
        }
        return true;
    }

    private String latestVersion() throws Exception {
        ByteArrayOutputStream manifest = new ByteArrayOutputStream();
        try (InputStream source = open("update-mail.json")) {
            FileUtils.copy(source, manifest);
        }
        return new JSONObject(manifest.toString()).getString("version");
    }

    private InputStream open(String file) throws IOException {
        URLConnection connection = new URL(RELEASE + file).openConnection();
        connection.setConnectTimeout((int) TimeUnit.SECONDS.toMillis(30));
        connection.setReadTimeout((int) TimeUnit.SECONDS.toMillis(30));
        return connection.getInputStream();
    }

    static boolean isAppOpen() {
        RunningAppProcessInfo state = new RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(state);
        return state.importance == RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
    }
}
