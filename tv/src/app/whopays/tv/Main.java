package app.whopays.tv;

import android.app.Activity;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

/** Android TV shell: the single-file web app in a full-screen WebView, driven by the remote (D-pad spatial navigation). */
public class Main extends Activity {
    private static final int LAYOUT_WIDTH = 1280;
    private WebView web;
    /** A text field has the focus (the page reports it): the WebView then keeps the D-pad to itself */
    private volatile boolean editing;

    /**
     * In a text field the keyboard (IME) takes up·down before the page ever sees them, so the remote would be stuck
     * there. Before the IME (pre-IME stage) they go to the page instead (`__tvLeaveField`), which moves the focus to
     * the control above or below.
     */
    private class FieldExitWebView extends WebView {
        FieldExitWebView() {
            super(Main.this);
        }

        @Override
        public boolean dispatchKeyEventPreIme(KeyEvent e) {
            int k = e.getKeyCode();
            if (editing && !keyboardShown() && (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN)) {
                if (e.getAction() == KeyEvent.ACTION_DOWN) {
                    String key = k == KeyEvent.KEYCODE_DPAD_UP ? "ArrowUp" : "ArrowDown";
                    evaluateJavascript("window.__tvLeaveField && __tvLeaveField('" + key + "')", null);
                }
                return true;
            }
            return super.dispatchKeyEventPreIme(e);
        }

        /** The on-screen keyboard is up: its rows take up·down */
        private boolean keyboardShown() {
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsets insets = getRootWindowInsets();
                return insets != null && insets.isVisible(WindowInsets.Type.ime());
            }
            // Older TVs: the keyboard takes part of the window
            Rect r = new Rect();
            getWindowVisibleDisplayFrame(r);
            return r.height() < getRootView().getHeight() * 0.85f;
        }
    }

    /** Called by the page (`window.WhoPaysTV`) */
    public class Bridge {
        @JavascriptInterface
        public void setEditing(boolean on) {
            editing = on;
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // WebView has no Screen Wake Lock API, and the TV screensaver would cut into a long game
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new FieldExitWebView();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " WhoPaysTV");
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        // Lay the page out 1280 CSS px wide (×1.5 on a 1080p TV): the wide-screen layout with text a step larger than
        // the 1366 laptop size, room left for the TV safe area (html.tv in index.css). A 1080p TV at density 320 would
        // otherwise give 960×540 (tablet layout, the board below its turn card)
        web.setInitialScale(Math.round(getResources().getDisplayMetrics().widthPixels * 100f / LAYOUT_WIDTH));
        web.addJavascriptInterface(new Bridge(), "WhoPaysTV");
        setContentView(web);
        web.requestFocus();
        if (state != null) web.restoreState(state);
        else web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    /** Back pressed in the lobby with nothing to go back to, waiting for a second press to exit */
    private long exitArmedAt;

    /**
     * Back = browser back: the app keeps screens, dialogs and the leave-game prompt in history. In the lobby, with no
     * history, a stray press must not close the app mid-evening: a second press within 2 s exits.
     */
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
            return;
        }
        long now = SystemClock.uptimeMillis();
        if (now - exitArmedAt < 2000) {
            super.onBackPressed();
            return;
        }
        exitArmedAt = now;
        Toast.makeText(this, "한 번 더 누르면 종료합니다", Toast.LENGTH_SHORT).show();
    }
}
