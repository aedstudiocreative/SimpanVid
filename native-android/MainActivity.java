package com.aedstudiocreative.simpanvid;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SimpanVidNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
