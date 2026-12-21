package com.aedstudiocreative.simpanvid;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SimpanVidNativePlugin.class);
        super.onCreate(savedInstanceState);

        // Route hardware/gesture back button to WebView so the app can navigate tabs
        // or show a friendly exit confirmation dialog instead of closing abruptly.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('simpanvid:back'));",
                            null
                        )
                    );
                } else {
                    finish();
                }
            }
        });
    }
}
