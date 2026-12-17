package com.toonova.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Toonova thin Android wrapper.
 *
 * One WebView that loads the hosted Toonova web app, so the APK stays very small (about 1 MB)
 * and all heavy work (voices, drawing, video export) runs on the server or inside the WebView.
 * 2 GB RAM phones only pay for one Activity and one WebView.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "toonova";
    private static final String KEY_URL = "app_url";
    private static final String BG = "#0B0D14";
    private static final String ACCENT = "#FF8A5B";
    private static final String TEXT = "#F5F1EA";
    private static final String MUTED = "#A7A2B3";

    private WebView webView;
    private String currentUrl = "";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String url = "";
        String built = BuildConfig.APP_URL == null ? "" : BuildConfig.APP_URL.trim();
        if (isWebUrl(built)) {
            url = built;
        } else {
            SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String saved = prefs.getString(KEY_URL, "");
            if (isWebUrl(saved)) url = saved;
        }
        if (isWebUrl(url)) {
            openWeb(url);
        } else {
            showSetup();
        }
    }

    private boolean isWebUrl(String s) {
        return s != null && (s.startsWith("https://") || s.startsWith("http://")) && s.length() > 10;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    /** First run without a baked-in URL: ask for the Toonova web address and remember it. */
    private void showSetup() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setBackgroundColor(Color.parseColor(BG));
        box.setPadding(dp(28), dp(28), dp(28), dp(28));

        TextView title = new TextView(this);
        title.setText("Toonova");
        title.setTextColor(Color.parseColor(TEXT));
        title.setTextSize(30);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(title);

        TextView hint = new TextView(this);
        hint.setText("Enter the web address of your Toonova app. The app opens it in one light WebView. You only need to do this once.");
        hint.setTextColor(Color.parseColor(MUTED));
        hint.setTextSize(15);
        hint.setPadding(0, dp(10), 0, dp(18));
        box.addView(hint);

        final EditText input = new EditText(this);
        input.setHint("https://your-toonova-address/");
        input.setHintTextColor(Color.parseColor("#6E6A7A"));
        input.setTextColor(Color.parseColor(TEXT));
        input.setTextSize(16);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        box.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button go = new Button(this);
        go.setText("Open Toonova");
        go.setAllCaps(false);
        go.setTextSize(16);
        go.setTypeface(Typeface.DEFAULT_BOLD);
        go.setTextColor(Color.parseColor("#150D17"));
        go.setBackgroundColor(Color.parseColor(ACCENT));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        lp.topMargin = dp(18);
        box.addView(go, lp);

        final Runnable submit = new Runnable() {
            @Override
            public void run() {
                String v = input.getText().toString().trim();
                if (!isWebUrl(v)) {
                    Toast.makeText(MainActivity.this, "Please enter an address that starts with https://", Toast.LENGTH_LONG).show();
                    return;
                }
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_URL, v).apply();
                openWeb(v);
            }
        };
        go.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                submit.run();
            }
        });
        input.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int actionId, android.view.KeyEvent event) {
                submit.run();
                return true;
            }
        });

        setContentView(box);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openWeb(String url) {
        currentUrl = url;
        if (webView == null) {
            webView = new WebView(this);
            webView.setBackgroundColor(Color.parseColor(BG));

            WebSettings s = webView.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);          // projects, residents, timelines and voice cache live in localStorage
            s.setDatabaseEnabled(true);
            s.setMediaPlaybackRequiresUserGesture(true);
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            s.setSupportZoom(false);
            s.setBuiltInZoomControls(false);
            s.setDisplayZoomControls(false);
            s.setAllowFileAccess(false);
            s.setAllowContentAccess(false);
            s.setGeolocationEnabled(false);
            s.setCacheMode(WebSettings.LOAD_DEFAULT);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            s.setUserAgentString(s.getUserAgentString() + " ToonovaAndroid/1.0");

            CookieManager.getInstance().setAcceptCookie(true);
            if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

            webView.addJavascriptInterface(new Bridge(), "Toonova");
            webView.setWebChromeClient(new WebChromeClient());
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri u = request.getUrl();
                    String scheme = u.getScheme() == null ? "" : u.getScheme();
                    if (scheme.equals("http") || scheme.equals("https")) return false; // stay in the app
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u)); // tel:, mailto:, etc.
                    } catch (Exception ignored) {
                    }
                    return true;
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request != null && request.isForMainFrame()) showOffline(view, request.getUrl().toString());
                }
            });

            // MP4 / WebM exports are blob: downloads. The DownloadListener cannot read blob: URLs
            // itself, so the page turns the blob into base64 and hands it to Bridge.saveFile().
            webView.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                    handleDownload(url, mimetype);
                }
            });
        }
        setContentView(webView);
        webView.loadUrl(url);
    }

    private void showOffline(WebView view, String failedUrl) {
        String safe = failedUrl.replace("\\", "\\\\").replace("'", "\\'");
        String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{margin:0;background:" + BG + ";color:" + TEXT + ";font-family:sans-serif;display:flex;"
                + "min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box}"
                + "h1{font-size:24px;margin:0 0 10px}p{color:" + MUTED + ";line-height:1.5;margin:0 0 22px}"
                + "button{background:" + ACCENT + ";color:#150D17;border:0;border-radius:999px;padding:14px 26px;font-size:16px;font-weight:700}"
                + "code{color:" + MUTED + ";font-size:12px;word-break:break-all}</style></head><body><div>"
                + "<h1>Toonova could not load</h1><p>Check your internet connection, or check that the Toonova server is running.</p>"
                + "<button onclick=\"location.replace('" + safe + "')\">Try again</button>"
                + "<p style='margin-top:18px'><code>" + escapeHtml(failedUrl) + "</code></p>"
                + "</div></body></html>";
        view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    private static String escapeHtml(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private void handleDownload(final String url, final String mimetype) {
        if (webView == null || url == null) return;
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            String safe = url.replace("'", "\\'");
            String js = "(function(){try{fetch('" + safe + "').then(function(r){return r.blob()}).then(function(b){"
                    + "var fr=new FileReader();fr.onload=function(){var t=b.type||'application/octet-stream';"
                    + "var n=t.indexOf('webm')>=0?'toonova-video.webm':(t.indexOf('mp4')>=0?'toonova-video.mp4':(t.indexOf('png')>=0?'toonova-image.png':'toonova-file'));"
                    + "Toonova.saveFile(n,t,fr.result)};fr.readAsDataURL(b)}).catch(function(e){Toonova.failed(String(e))})"
                    + "}catch(e){Toonova.failed(String(e))}})()";
            webView.evaluateJavascript(js, null);
            return;
        }
        if (url.startsWith("http://") || url.startsWith("https://")) {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType(mimetype);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "Toonova/" + guessName(mimetype));
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) req.addRequestHeader("cookie", cookies);
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) dm.enqueue(req);
            } catch (Exception e) {
                Toast.makeText(this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        }
    }

    private static String guessName(String mime) {
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        if (mime != null && mime.contains("webm")) return "toonova-" + stamp + ".webm";
        if (mime != null && mime.contains("png")) return "toonova-" + stamp + ".png";
        return "toonova-" + stamp + ".mp4";
    }

    /** Methods exposed to the web page as window.Toonova.* */
    private class Bridge {
        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String dataUrl) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (dataUrl == null || !dataUrl.startsWith("data:")) throw new Exception("empty file data");
                        int comma = dataUrl.indexOf(',');
                        String b64 = dataUrl.substring(comma + 1);
                        byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                        String safeName = sanitize(name);
                        String saved = writeToDownloads(safeName, mime, bytes);
                        toast("Saved to Downloads/Toonova/" + saved);
                    } catch (final Exception e) {
                        toast("Could not save the file: " + e.getMessage());
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void failed(final String message) {
            toast("Export failed in the app: " + message);
        }
    }

    private static String sanitize(String name) {
        String n = name == null ? "toonova-file" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (n.isEmpty()) n = "toonova-file";
        return n;
    }

    private String writeToDownloads(String name, String mime, byte[] bytes) throws Exception {
        String base = name;
        String ext = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0) {
            base = name.substring(0, dot);
            ext = name.substring(dot);
        }
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        String finalName = base + "-" + stamp + ext;
        String type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
            values.put(MediaStore.Downloads.MIME_TYPE, type);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Toonova");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new Exception("cannot create download file");
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new Exception("cannot open download file");
                out.write(bytes);
                out.flush();
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(uri, values, null, null);
            return finalName;
        }

        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Toonova");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("cannot create Downloads/Toonova");
        File outFile = new File(dir, finalName);
        try (FileOutputStream out = new FileOutputStream(outFile)) {
            out.write(bytes);
            out.flush();
        }
        return outFile.getName();
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("Toonova");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
