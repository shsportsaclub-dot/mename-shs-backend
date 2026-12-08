package com.shsports.scoringheroes;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.view.WindowInsets;
import android.os.Build;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Scoring Heroes Android app: a thin native shell around the live web app.
 * The app itself updates on the server, so a new APK is needed only when this shell changes.
 */
public class MainActivity extends Activity {
    private static final String HOME = "https://scoring-heroes-api.onrender.com/";
    private static final int REQ_FILE = 11;
    private static final int REQ_CAMERA = 12;

    private WebView web;
    private FrameLayout root;
    private View fullView;
    private WebChromeClient.CustomViewCallback fullCb;
    private int crashes = 0;
    private Button broadcastButton;
    private ValueCallback<Uri[]> filePicker;
    private PermissionRequest pendingCamera;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = new FrameLayout(this);
        broadcastButton = new Button(this);
        broadcastButton.setText("LIVE TV DEMO");
        broadcastButton.setAllCaps(false);
        broadcastButton.setContentDescription("Open Scoring Heroes global broadcast demo");
        FrameLayout.LayoutParams broadcastLayout = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.END | Gravity.BOTTOM);
        int margin = (int) (16 * getResources().getDisplayMetrics().density);
        broadcastLayout.setMargins(margin, margin, margin, margin);
        root.addView(broadcastButton, broadcastLayout);
        broadcastButton.setOnClickListener(v -> web.loadUrl(HOME + "broadcast-demo"));
        setContentView(root);
        setupWeb(savedInstanceState, null);
    }

    /** Builds the WebView. Also used to rebuild it after its drawing process stopped (3D / video ran out of memory): the app stays open and reloads the page. */
    @SuppressLint("SetJavaScriptEnabled")
    private void setupWeb(Bundle savedInstanceState, String reloadUrl) {
        web = new WebView(this);
        root.addView(web, 0, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        // Keep the app inside the visible screen: leave room for the status bar, the navigation / gesture bar and any camera cut-out,
        // whether or not the system draws edge-to-edge (forced on Android 15+).
        web.setOnApplyWindowInsetsListener((v, ins) -> {
            int l, t, r, bt;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets in = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                l = in.left; t = in.top; r = in.right; bt = in.bottom;
            } else {
                l = ins.getSystemWindowInsetLeft(); t = ins.getSystemWindowInsetTop();
                r = ins.getSystemWindowInsetRight(); bt = ins.getSystemWindowInsetBottom();
            }
            v.setPadding(l, t, r, bt);
            return Build.VERSION.SDK_INT >= 30 ? WindowInsets.CONSUMED : ins.consumeSystemWindowInsets();
        });
        web.setBackgroundColor(0xFF0A1F5C);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " ScoringHeroesApp/1.0");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                broadcastButton.setVisibility(url != null && url.contains("/broadcast-demo")
                        ? View.GONE : View.VISIBLE);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost();
                String scheme = u.getScheme();
                if (("https".equals(scheme) || "http".equals(scheme)) && host != null && host.equals(Uri.parse(HOME).getHost())) {
                    return false;
                }
                openOutside(u);
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // The page's drawing process stopped (usually out of memory on a heavy 3D page). Without this the whole app closes.
                // Keep the app open: throw away the dead WebView, build a fresh one and reload in light mode (no 3D).
                String last = view.getUrl();
                if (view == web) {
                    root.removeView(web);
                    web.destroy();
                    web = null;
                    crashes++;
                    String url = (last == null || last.startsWith("file:")) ? HOME : last;
                    url = url + (url.contains("?") ? "&" : "?") + "lite=1";
                    if (crashes > 3) url = HOME + "?lite=1";
                    setupWeb(null, url);
                } else {
                    view.destroy();
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    view.loadUrl("file:///android_asset/offline.html");
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // full screen for the live player / 3D game (a WebView has no full screen of its own)
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullView != null) { callback.onCustomViewHidden(); return; }
                fullView = view;
                fullCb = callback;
                root.addView(view, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
                broadcastButton.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                hideFull();
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePicker != null) {
                    filePicker.onReceiveValue(null);
                }
                filePicker = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    filePicker = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        boolean wantsCamera = false;
                        for (String r : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                                wantsCamera = true;
                            }
                        }
                        if (!wantsCamera) {
                            request.deny();
                            return;
                        }
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                        } else {
                            pendingCamera = request;
                            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                        }
                    }
                });
            }
        });

        if (reloadUrl != null) {
            web.loadUrl(reloadUrl);
        } else if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(HOME);
        }
    }

    private void hideFull() {
        if (fullView == null) return;
        root.removeView(fullView);
        fullView = null;
        WebChromeClient.CustomViewCallback cb = fullCb;
        fullCb = null;
        if (cb != null) cb.onCustomViewHidden();
        broadcastButton.setVisibility(View.VISIBLE);
    }

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            // no app can open this link: ignore
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (filePicker != null) {
                filePicker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                filePicker = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_CAMERA && pendingCamera != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingCamera.deny();
            }
            pendingCamera = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    /** Back goes one screen back inside the app (modal, player, match, article, then Home); on Home it leaves the app. */
    @Override
    public void onBackPressed() {
        if (fullView != null) {
            hideFull();
            return;
        }
        if (web == null) { super.onBackPressed(); return; }
        String js = "(function(){try{"
                + "if(UI.modal){UI.modal=null;render();return 1}"
                + "if(UI.view==='wplayer'){A.wpBack();return 1}"
                + "if(UI.view==='wmatch'){A.wBack();return 1}"
                + "if(UI.view==='article'){A.artBack();return 1}"
                + "if(UI.view&&UI.view!=='home'){UI.view='home';render();return 1}"
                + "}catch(e){}return 0})()";
        if (web.getUrl() != null && web.getUrl().contains("/broadcast-demo")) {
            if (web.canGoBack()) web.goBack(); else web.loadUrl(HOME);
            return;
        }
        web.evaluateJavascript(js, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (!"1".equals(value)) {
                    MainActivity.super.onBackPressed();
                }
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }
}
