package io.github.jawadtrader22.boloai;

import android.content.Context;
import android.media.AudioManager;
import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Keeps the screen on during a lesson (like a video call), so Android doesn't dim and lock it mid-conversation.
 *  Ending it also resets the audio mode back to normal media playback. */
@CapacitorPlugin(name = "Screen")
public class ScreenPlugin extends Plugin {

    @PluginMethod
    public void keepOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                // Lesson over: leave the WebView's "call" audio mode, or the phone stays in it until the app is killed.
                AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
                if (am != null) am.setMode(AudioManager.MODE_NORMAL);
            }
            call.resolve();
        });
    }
}
