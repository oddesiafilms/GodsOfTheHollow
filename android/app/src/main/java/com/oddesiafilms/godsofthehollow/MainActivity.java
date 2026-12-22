package com.oddesiafilms.godsofthehollow;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Gods of the Hollow on Android: the whole web game ships inside the app (assets/www) and is served
 * from a private https address, so it plays offline exactly as it does in the browser.
 * On launch it quietly checks GitHub for a newer release and asks before installing it.
 */
public class MainActivity extends Activity {
    private static final String GAME_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String RELEASES = "https://api.github.com/repos/oddesiafilms/GodsOfTheHollow/releases/latest";

    private WebView web;
    private long downloadId = -1;
    private String pendingApkUrl;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        web.setBackgroundColor(0xff000000);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
        });
        setContentView(web);
        hideSystemBars();
        web.loadUrl(GAME_URL);

        new Handler(Looper.getMainLooper()).postDelayed(this::checkForUpdate, 4000);
    }

    // ---------- full screen ----------
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    // ---------- leaving and returning: pause the game and silence it ----------
    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) {
            web.evaluateJavascript("try{window.game&&game.pause(true);window.__gothAudio&&__gothAudio.suspend();}catch(e){}", null);
            web.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        if (web != null) {
            web.onResume();
            web.evaluateJavascript("try{window.__gothAudio&&__gothAudio.resume();}catch(e){}", null);
        }
    }

    // ---------- back button: pause / resume the game; on the title screen, leave ----------
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
                "(function(){try{var g=window.game;if(!g)return 'exit';"
                        + "if(g.mode==='play'){g.pause(true);return 'ok';}"
                        + "if(g.mode==='paused'){g.pause(false);return 'ok';}"
                        + "}catch(e){}return 'exit';})()",
                v -> { if (v != null && v.contains("exit")) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() {
        try { unregisterReceiver(onDownloaded); } catch (Exception ignored) { }
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------- updates ----------
    private void checkForUpdate() {
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(RELEASES).openConnection();
                c.setRequestProperty("Accept", "application/vnd.github+json");
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                if (c.getResponseCode() != 200) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                }
                JSONObject rel = new JSONObject(sb.toString());
                int latest = Integer.parseInt(rel.getString("tag_name").replaceAll("[^0-9]", ""));
                if (latest <= BuildConfig.VERSION_CODE) return;
                String apk = null;
                JSONArray assets = rel.getJSONArray("assets");
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    if (a.getString("name").endsWith(".apk")) { apk = a.getString("browser_download_url"); break; }
                }
                if (apk == null) return;
                final String url = apk, notes = rel.optString("name", "A new version");
                runOnUiThread(() -> askToUpdate(url, notes));
            } catch (Exception ignored) {
                // offline, or GitHub unreachable: just play
            }
        }).start();
    }

    private void askToUpdate(String url, String notes) {
        if (isFinishing()) return;
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Update available")
                .setMessage(notes + " is ready. Download and install it now?")
                .setPositiveButton("Update", (d, w) -> startDownload(url))
                .setNegativeButton("Later", null)
                .show();
    }

    private void startDownload(String url) {
        // Android asks once for permission to install updates from this app
        if (!getPackageManager().canRequestPackageInstalls()) {
            pendingApkUrl = url;
            Toast.makeText(this, "Allow Gods of the Hollow to install updates, then press back.", Toast.LENGTH_LONG).show();
            startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())), 77);
            return;
        }
        File dir = new File(getExternalFilesDir(null), "updates");
        dir.mkdirs();
        File out = new File(dir, "GodsOfTheHollow.apk");
        if (out.exists()) out.delete();
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
                .setTitle("Gods of the Hollow update")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationUri(Uri.fromFile(out));
        downloadId = dm.enqueue(req);
        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(onDownloaded, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(onDownloaded, f);
        Toast.makeText(this, "Downloading the update…", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == 77 && pendingApkUrl != null && getPackageManager().canRequestPackageInstalls()) {
            String u = pendingApkUrl; pendingApkUrl = null; startDownload(u);
        }
    }

    private final BroadcastReceiver onDownloaded = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id != downloadId) return;
            File apk = new File(new File(getExternalFilesDir(null), "updates"), "GodsOfTheHollow.apk");
            if (!apk.exists()) return;
            Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", apk);
            Intent install = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(install);
        }
    };
}
