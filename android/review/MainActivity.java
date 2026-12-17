package com.shsports.scoringheroes.review;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String LOCAL = "https://appassets.androidplatform.net";
    private static final String ENTRY = LOCAL + "/sh-match-centre/sh-apk-live-view.html";
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebView web = new WebView(this);
        web.setBackgroundColor(0xff0e1318);
        web.setOnApplyWindowInsetsListener((v,ins) -> {
            if(android.os.Build.VERSION.SDK_INT>=30) {
                android.graphics.Insets i=ins.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
                v.setPadding(i.left,i.top,i.right,i.bottom);
            }
            return ins;
        });
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri=req.getUrl();
                if (!"appassets.androidplatform.net".equals(uri.getHost())) return null;
                String path=uri.getPath();
                if ("https".equals(uri.getScheme()) && "GET".equals(req.getMethod()) && path!=null &&
                    path.matches("/sh-match-centre/(?:[a-z0-9.-]+|api/player-avatar/(?:ykp[a-z0-9]{6,32}|sh-placeholder)\\.svg)") && !path.contains("..")) {
                    String type=path.endsWith(".mjs")?"text/javascript":path.endsWith(".css")?"text/css":
                        path.endsWith(".svg")?"image/svg+xml":"text/html";
                    try {return new WebResourceResponse(type,"UTF-8",getAssets().open(path.substring(1)));}
                    catch(IOException missing) { /* Return a local 404, not the internet. */ }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                if(!req.isForMainFrame())return true;
                Uri uri=req.getUrl();
                if("https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost()))return false;
                if("https".equals(uri.getScheme()) && "scoring-heroes-api.onrender.com".equals(uri.getHost()) &&
                    "/virtual-live".equals(uri.getPath())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        web.loadUrl(ENTRY);
    }
}
