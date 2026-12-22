package com.oddesiafilms.godsofthehollow;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.os.Environment;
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
        resumedNow = false;
        if (web != null) {
            web.evaluateJavascript("try{window.game&&game.pause(true);window.__gothAudio&&__gothAudio.suspend();}catch(e){}", null);
            web.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumedNow = true;
        if (pendingInstall != null) { Uri u = pendingInstall; pendingInstall = null; install(u); }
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
                final int ver = latest;
                runOnUiThread(() -> { if (ver == prefs().getInt("ver", 0) && downloadedOk()) offerDownloaded(); else askToUpdate(url, notes, ver); });
            } catch (Exception ignored) {
                // offline, or GitHub unreachable: just play
            }
        }).start();
    }

    private void askToUpdate(String url, String notes, int ver) {
        if (isFinishing()) return;
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Update available")
                .setMessage(notes + " is ready. Download and install it now?")
                .setPositiveButton("Update", (d, w) -> startDownload(url, ver))
                .setNegativeButton("Later", null)
                .show();
    }

    private int pendingVer;
    private Uri pendingInstall;
    private boolean resumedNow;
    private AlertDialog progress;
    private final Handler poll = new Handler(Looper.getMainLooper());

    private SharedPreferences prefs() { return getSharedPreferences("updates", MODE_PRIVATE); }

    private void startDownload(String url, int ver) {
        // Android asks once for permission to install updates from this app
        if (!getPackageManager().canRequestPackageInstalls()) {
            pendingApkUrl = url; pendingVer = ver;
            Toast.makeText(this, "Allow Gods of the Hollow to install updates, then press back.", Toast.LENGTH_LONG).show();
            startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())), 77);
            return;
        }
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        long old = prefs().getLong("id", -1);
        if (old >= 0) { try { dm.remove(old); } catch (Exception ignored) { } }
        // saved in the normal Downloads folder, so it can always be found and tapped there too
        String name = "GodsOfTheHollow-v" + ver + ".apk";
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
                .setTitle("Gods of the Hollow update")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        downloadId = dm.enqueue(req);
        prefs().edit().putLong("id", downloadId).putInt("ver", ver).apply();
        progress = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Downloading the update")
                .setMessage("Starting…")
                .setNegativeButton("Hide", null)
                .show();
        poll.postDelayed(this::checkDownload, 1000);
    }

    // watch the download ourselves (more reliable than waiting for the system's broadcast)
    private void checkDownload() {
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(downloadId))) {
            if (c == null || !c.moveToFirst()) { closeProgress(); return; }
            int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long got = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            long tot = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            if (st == DownloadManager.STATUS_SUCCESSFUL) { closeProgress(); ready(dm.getUriForDownloadedFile(downloadId)); return; }
            if (st == DownloadManager.STATUS_FAILED) { closeProgress(); Toast.makeText(this, "The update download failed. Try again later.", Toast.LENGTH_LONG).show(); return; }
            if (progress != null && progress.isShowing() && tot > 0) progress.setMessage((got * 100 / tot) + "%  ·  " + (got >> 20) + " of " + (tot >> 20) + " MB");
        } catch (Exception e) { closeProgress(); return; }
        poll.postDelayed(this::checkDownload, 700);
    }
    private void closeProgress() { if (progress != null) { try { progress.dismiss(); } catch (Exception ignored) { } progress = null; } }

    private void ready(Uri uri) {
        if (uri == null) return;
        if (resumedNow) install(uri); else pendingInstall = uri;   // Android won't open the installer while we're in the background
    }
    private void install(Uri uri) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "Open your Downloads folder and tap GodsOfTheHollow-v" + prefs().getInt("ver", 0) + ".apk to install.", Toast.LENGTH_LONG).show();
        }
    }

    private boolean downloadedOk() {
        long id = prefs().getLong("id", -1); if (id < 0) return false;
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
            return c != null && c.moveToFirst() && c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) == DownloadManager.STATUS_SUCCESSFUL;
        } catch (Exception e) { return false; }
    }

    // an update that finished downloading earlier (say, while the app was closed): offer to install it
    private void offerDownloaded() {
        long id = prefs().getLong("id", -1); int ver = prefs().getInt("ver", 0);
        if (id < 0 || ver <= BuildConfig.VERSION_CODE) return;
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
            if (c == null || !c.moveToFirst() || c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) != DownloadManager.STATUS_SUCCESSFUL) return;
        } catch (Exception e) { return; }
        final Uri uri = dm.getUriForDownloadedFile(id);
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Update downloaded")
                .setMessage("Version " + ver + " is downloaded. Install it now?")
                .setPositiveButton("Install", (d, w) -> install(uri))
                .setNegativeButton("Later", null)
                .show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == 77 && pendingApkUrl != null && getPackageManager().canRequestPackageInstalls()) {
            String u = pendingApkUrl; pendingApkUrl = null; startDownload(u, pendingVer);
        }
    }
}
