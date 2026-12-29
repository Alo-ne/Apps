package com.wails.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class MailBoot extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        context.startForegroundService(new Intent(context, MailService.class));
    }
}
