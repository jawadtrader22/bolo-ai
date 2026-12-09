package io.github.jawadtrader22.boloai;

import android.media.AudioManager;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class); // must be before super.onCreate
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // The WebView switches to "call" audio mode while the mic is open, which moves the volume
        // buttons to call volume. Aria's voice plays as media, so keep the buttons on media volume.
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
    }
}
