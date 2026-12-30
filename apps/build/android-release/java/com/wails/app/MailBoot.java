package com.wails.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class MailBoot extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            context.startForegroundService(new Intent(context, MailService.class));
        } catch (IllegalStateException e) {
            Log.w("MailBoot", "not allowed yet, opening the app starts it", e);
        }
    }
}
