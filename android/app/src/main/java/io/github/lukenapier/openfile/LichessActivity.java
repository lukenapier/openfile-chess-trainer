package io.github.lukenapier.openfile;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lichess's own study pages, plus one button that hands the open study back to the app. */
public class LichessActivity extends AppCompatActivity {

    static final String EXTRA_URL = "url";
    static final String EXTRA_STUDY = "study";
    static final String HOME = "https://lichess.org/study/all/popular";

    private static final Pattern STUDY = Pattern.compile("^https://lichess\\.org/study/(\\w{8})(?:[/?#].*)?$");

    private WebView web;
    private Button take;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        Button close = button(R.string.lichess_close, "#17503f", "#fff0d2");
        close.setId(R.id.lichess_close);
        close.setOnClickListener(v -> finish());
        take = button(R.string.lichess_import, "#ff6b4a", "#0a1f18");
        take.setId(R.id.lichess_import);
        take.setVisibility(View.GONE);
        take.setOnClickListener(v -> {
            String study = studyIn(web.getUrl());
            if (study == null) return;
            setResult(RESULT_OK, new Intent().putExtra(EXTRA_STUDY, study));
            finish();
        });

        LinearLayout bar = new LinearLayout(this);
        int gap = Math.round(8 * getResources().getDisplayMetrics().density);
        bar.setPadding(gap, gap, gap, gap);
        bar.addView(close, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams wide = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 2);
        wide.setMarginStart(gap);
        bar.addView(take, wide);

        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new Client());

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Color.parseColor("#0e3b2e"));
        page.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        page.addView(bar);
        ViewCompat.setOnApplyWindowInsetsListener(page, (view, insets) -> {
            Insets safe = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(page);
        // Light icons, since the bars sit on dark green whatever the phone's theme.
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), page);
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (web.canGoBack()) web.goBack();
                    else finish();
                }
            }
        );

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        if (web.getUrl() == null) {
            String url = getIntent().getStringExtra(EXTRA_URL);
            web.loadUrl(url != null && onLichess(Uri.parse(url)) ? url : HOME);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onDestroy() {
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private Button button(int text, String background, String foreground) {
        Button button = new Button(this);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextSize(17);
        button.setBackgroundTintList(ColorStateList.valueOf(Color.parseColor(background)));
        button.setTextColor(Color.parseColor(foreground));
        return button;
    }

    static String studyIn(String url) {
        Matcher found = STUDY.matcher(url == null ? "" : url);
        return found.matches() ? found.group(1) : null;
    }

    static boolean onLichess(Uri url) {
        String host = url.getHost();
        return "https".equals(url.getScheme()) && host != null && (host.equals("lichess.org") || host.endsWith(".lichess.org"));
    }

    private class Client extends WebViewClient {

        /** Only Lichess opens in here; anything else goes to the user's browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (onLichess(url)) return false;
            String scheme = url.getScheme();
            if ("https".equals(scheme) || "http".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException e) {
                    // No browser on this device, so there's nowhere to send it.
                }
            }
            return true;
        }

        /** Also called for in-page navigation, which Lichess uses between chapters. */
        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            take.setVisibility(studyIn(url) == null ? View.GONE : View.VISIBLE);
        }
    }
}
