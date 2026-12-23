package com.leonidasecrets.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugin: save progress backup straight into Downloads.
        registerPlugin(SolDownloadsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
