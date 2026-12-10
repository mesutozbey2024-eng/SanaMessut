package com.sanamessut.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int BRAND_BLUE = Color.rgb(37, 99, 235);
    private SystemTtsPlugin systemTts;
    private View topBarOverlay;
    private View bottomBarOverlay;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBarColors();
        installSystemBarOverlays();
    }

    private void applySystemBarColors() {
        Window window = getWindow();
        window.setStatusBarColor(BRAND_BLUE);
        window.setNavigationBarColor(BRAND_BLUE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
            window.setNavigationBarDividerColor(BRAND_BLUE);
        }
        window.getDecorView().setSystemUiVisibility(
            window.getDecorView().getSystemUiVisibility()
                & ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR)
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
        }
    }

    private void installSystemBarOverlays() {
        View content = findViewById(android.R.id.content);
        if (!(content instanceof ViewGroup)) return;

        FrameLayout container = (FrameLayout) content;
        topBarOverlay = createBarOverlay(Gravity.TOP);
        bottomBarOverlay = createBarOverlay(Gravity.BOTTOM);
        container.addView(topBarOverlay);
        container.addView(bottomBarOverlay);

        container.setOnApplyWindowInsetsListener((view, insets) -> {
            int topInset;
            int bottomInset;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                topInset = insets.getInsets(WindowInsets.Type.statusBars()).top;
                bottomInset = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
            } else {
                topInset = insets.getSystemWindowInsetTop();
                bottomInset = insets.getSystemWindowInsetBottom();
            }
            updateOverlayHeight(topBarOverlay, topInset, Gravity.TOP);
            updateOverlayHeight(bottomBarOverlay, bottomInset, Gravity.BOTTOM);
            return insets;
        });
        container.requestApplyInsets();
    }

    private View createBarOverlay(int gravity) {
        View overlay = new View(this);
        overlay.setBackgroundColor(BRAND_BLUE);
        overlay.setClickable(false);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            gravity
        );
        overlay.setLayoutParams(params);
        return overlay;
    }

    private void updateOverlayHeight(View overlay, int height, int gravity) {
        if (overlay == null) return;
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) overlay.getLayoutParams();
        params.height = height;
        params.gravity = gravity;
        overlay.setLayoutParams(params);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (systemTts == null) {
            WebView webView = this.bridge.getWebView();
            systemTts = new SystemTtsPlugin(this, webView);
            webView.addJavascriptInterface(systemTts, "SystemTts");
        }
    }

    @Override
    public void onDestroy() {
        if (systemTts != null) {
            systemTts.shutdown();
        }
        super.onDestroy();
    }
}
