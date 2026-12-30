package io.github.lukenapier.openfile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.view.Window;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The native parts of the app: Lichess's study pages, links shared from other apps, and the system bars. */
@CapacitorPlugin(name = "Openfile")
public class OpenfilePlugin extends Plugin {

    @Override
    public void load() {
        passOnSharedText(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        passOnSharedText(intent);
    }

    /** Resolves with the chosen study's id, or with nothing if the user just closed the page. */
    @PluginMethod
    public void browse(PluginCall call) {
        Intent intent = new Intent(getContext(), LichessActivity.class);
        intent.putExtra(LichessActivity.EXTRA_URL, call.getString("url", LichessActivity.HOME));
        startActivityForResult(call, intent, "browsed");
    }

    @ActivityCallback
    private void browsed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject answer = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            answer.put("id", result.getData().getStringExtra(LichessActivity.EXTRA_STUDY));
        }
        call.resolve(answer);
    }

    /**
     * Colours what's behind the status and navigation bars, and picks icons that show up on it.
     * The page only reaches under the bars on recent WebViews; on the rest, this is what's seen there.
     */
    @PluginMethod
    public void paintBars(PluginCall call) {
        int color = Color.parseColor(call.getString("color", "#0e3b2e"));
        boolean light = Color.luminance(color) > 0.4;
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.getDecorView().setBackgroundColor(color);
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(light);
            bars.setAppearanceLightNavigationBars(light);
            call.resolve();
        });
    }

    private void passOnSharedText(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        // The same intent comes back when Android recreates the activity; only use it once.
        intent.setAction(Intent.ACTION_MAIN);
        if (text == null) return;
        JSObject data = new JSObject();
        data.put("text", text);
        notifyListeners("shared", data, true);
    }
}
