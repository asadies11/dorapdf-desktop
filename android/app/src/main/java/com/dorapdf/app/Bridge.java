package com.dorapdf.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/** window.DoraAndroid — called by assets/android/shim.js. */
public final class Bridge {
    private final MainActivity a;
    private final AtomicInteger ids = new AtomicInteger(1);
    private final Map<Integer, Save> saves = new HashMap<>();
    private volatile boolean packRunning = false;
    private Runnable afterStoragePermission;

    Bridge(MainActivity a) { this.a = a; }

    private void cb(String cbId, Object result) {
        String json = JSONObject.quote(String.valueOf(result));
        a.js("window.__doraCb&&window.__doraCb(" + JSONObject.quote(cbId) + "," + json + ")");
    }

    // ---------------------------------------------------------------- info
    @JavascriptInterface public String info() {
        try {
            JSONObject o = new JSONObject();
            o.put("version", BuildConfig.VERSION_NAME); o.put("platform", "android"); o.put("sdk", Build.VERSION.SDK_INT);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public boolean online() { return a.isOnline(); }
    @JavascriptInterface public void openExternal(String url) { if (url != null && url.matches("^(https?|mailto):.*")) a.openExternal(url); }

    // ---------------------------------------------------------------- license
    @JavascriptInterface public String status() { return a.license.status().toString(); }
    @JavascriptInterface public void activate(String key, String cbId) {
        a.io.execute(() -> { JSONObject r = a.license.activate(key); cb(cbId, r); a.ui.postDelayed(a::planMaybeChanged, r.optBoolean("ok") ? 900 : 0); });
    }
    @JavascriptInterface public void refresh(String cbId) {
        a.io.execute(() -> { JSONObject r = a.license.refresh(); cb(cbId, r); a.ui.post(a::planMaybeChanged); });
    }
    @JavascriptInterface public void deactivate(String cbId) {
        a.io.execute(() -> { JSONObject r = a.license.deactivate(); cb(cbId, r); a.ui.postDelayed(a::planMaybeChanged, 600); });
    }

    // ---------------------------------------------------------------- offline pack
    @JavascriptInterface public String packInfo() {
        try {
            JSONObject o = new JSONObject();
            int total = a.mirror.packUrls().size(), missing = a.mirror.missing().length();
            o.put("total", total); o.put("missing", missing); o.put("complete", missing == 0);
            o.put("sizeMB", Math.round(a.mirror.sizeOnDisk() / 1048576.0)); o.put("running", packRunning);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public void downloadPack(String cbId) {
        if (packRunning) return;
        if (!a.license.isMax()) { cb(cbId, "{\"ok\":false,\"message\":\"The offline pack is part of Max.\"}"); return; }
        if (!a.isOnline()) { cb(cbId, "{\"ok\":false,\"message\":\"Connect to Wi-Fi or mobile data to download the offline pack.\"}"); return; }
        packRunning = true;
        a.io.execute(() -> {
            int fails = a.mirror.downloadPack((d, t, n) -> a.js("window.__doraPack&&window.__doraPack(" + d + "," + t + "," + JSONObject.quote(n) + ")"));
            packRunning = false;
            cb(cbId, fails == 0 ? "{\"ok\":true}" : "{\"ok\":false,\"message\":\"" + fails + " files could not be downloaded. Tap again to retry.\"}");
        });
    }

    // ---------------------------------------------------------------- saving files to Downloads/DoraPDF
    private static final class Save { String name, mime; Uri uri; File file; OutputStream out; }

    @JavascriptInterface public int saveBegin(String name, String mime) {
        Save s = new Save();
        s.name = clean(name); s.mime = (mime == null || mime.isEmpty()) ? guess(s.name) : mime;
        int id = ids.getAndIncrement();
        synchronized (saves) { saves.put(id, s); }
        return id;
    }

    @JavascriptInterface public boolean saveChunk(int id, String b64) {
        Save s; synchronized (saves) { s = saves.get(id); }
        if (s == null) return false;
        try {
            if (s.out == null) open(s);
            s.out.write(Base64.decode(b64, Base64.DEFAULT));
            return true;
        } catch (Exception e) { return false; }
    }

    @JavascriptInterface public String saveEnd(int id) {
        Save s; synchronized (saves) { s = saves.remove(id); }
        if (s == null) return "{\"ok\":false}";
        try {
            if (s.out == null) open(s);
            s.out.close();
            if (s.uri != null && Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                a.getContentResolver().update(s.uri, v, null, null);
            }
            int fid = ids.getAndIncrement();
            synchronized (saved) { saved.put(fid, s); }
            a.ui.postDelayed(a::maybeInterstitial, 1200);
            JSONObject o = new JSONObject(); o.put("ok", true); o.put("id", fid); o.put("name", s.name); o.put("where", "Downloads/DoraPDF");
            return o.toString();
        } catch (Exception e) { return "{\"ok\":false,\"message\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}"; }
    }

    private final Map<Integer, Save> saved = new HashMap<>();

    @JavascriptInterface public void openSaved(int id) {
        Save s; synchronized (saved) { s = saved.get(id); }
        if (s == null) return;
        try {
            Uri u = s.uri != null ? s.uri : FileProvider.getUriForFile(a, "com.dorapdf.app.files", s.file);
            Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, s.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            a.startActivity(Intent.createChooser(i, "Open with"));
        } catch (Exception ignored) {}
    }

    @JavascriptInterface public void shareSaved(int id) {
        Save s; synchronized (saved) { s = saved.get(id); }
        if (s == null) return;
        try {
            Uri u = s.uri != null ? s.uri : FileProvider.getUriForFile(a, "com.dorapdf.app.files", s.file);
            Intent i = new Intent(Intent.ACTION_SEND).setType(s.mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            a.startActivity(Intent.createChooser(i, "Share"));
        } catch (Exception ignored) {}
    }

    private void open(Save s) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, s.name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, s.mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DoraPDF");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            ContentResolver r = a.getContentResolver();
            s.uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (s.uri == null) throw new Exception("Could not create the file");
            s.out = r.openOutputStream(s.uri);
        } else {
            File dir;
            if (a.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "DoraPDF");
            } else {
                a.ui.post(() -> a.requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 43));
                dir = new File(a.getExternalFilesDir(null), "DoraPDF");
            }
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            File f = new File(dir, s.name); int n = 1;
            String base = s.name.contains(".") ? s.name.substring(0, s.name.lastIndexOf('.')) : s.name;
            String ext = s.name.contains(".") ? s.name.substring(s.name.lastIndexOf('.')) : "";
            while (f.exists()) f = new File(dir, base + " (" + (n++) + ")" + ext);
            s.file = f; s.out = new FileOutputStream(f);
        }
    }

    void onStoragePermission(boolean ok) { if (afterStoragePermission != null) afterStoragePermission.run(); }

    private static String clean(String n) {
        n = n == null ? "" : n.replaceAll("[\\\\/:*?\"<>|\\u0000-\\u001f]", "_").trim();
        return n.isEmpty() ? "dorapdf-file" : (n.length() > 120 ? n.substring(n.length() - 120) : n);
    }
    private static String guess(String name) {
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1).toLowerCase() : "";
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return m == null ? "application/octet-stream" : m;
    }
}
