package com.dorapdf.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Offline store for the libraries, OCR languages and AI models the tools load from CDNs.
 * Files are saved the first time they are used ("cache as you go"); Max users can also
 * download the whole pack at once so every tool works with no internet.
 */
public final class Mirror {
    static final String UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private final File dir;
    private final Context ctx;
    private JSONObject idx;

    Mirror(Context c) {
        ctx = c.getApplicationContext();
        dir = new File(ctx.getFilesDir(), "offline");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        try { idx = new JSONObject(readFile(new File(dir, "index.json"))); } catch (Exception e) { idx = new JSONObject(); }
    }

    static String key(String url) { int i = url.indexOf('#'); return i >= 0 ? url.substring(0, i) : url; }

    /** Cached entry for this URL (redirects followed), or null. */
    synchronized Hit get(String url) {
        String u = key(url);
        for (int hop = 0; hop < 5; hop++) {
            JSONObject e = idx.optJSONObject(u);
            if (e == null) return null;
            if (e.has("l")) { u = e.optString("l"); continue; }
            File f = new File(dir, e.optString("f"));
            if (!f.exists()) return null;
            return new Hit(f, e.optString("t", "application/octet-stream"));
        }
        return null;
    }

    static final class Hit { final File file; final String type; Hit(File f, String t) { file = f; type = t; } }

    private synchronized void put(String url, JSONObject entry) {
        try { idx.put(url, entry); writeFile(new File(dir, "index.json"), idx.toString().getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) {}
    }

    /** Download a URL, save it, and return the saved entry. Throws when offline. */
    Hit fetch(String url) throws Exception {
        url = key(url);
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(15000); c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", UA);
        int code = c.getResponseCode();
        if (code != 200) { c.disconnect(); throw new Exception("HTTP " + code); }
        String type = c.getContentType() == null ? "application/octet-stream" : c.getContentType();
        String finalUrl = key(c.getURL().toString());
        String name = License.sha256Hex(finalUrl).substring(0, 40) + ".bin";
        File tmp = new File(dir, name + ".part"), out = new File(dir, name);
        try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(tmp)) {
            byte[] b = new byte[65536]; int n;
            while ((n = in.read(b)) > 0) fo.write(b, 0, n);
        } finally { c.disconnect(); }
        if (!tmp.renameTo(out)) throw new Exception("Could not save " + url);
        JSONObject e = new JSONObject(); e.put("f", name); e.put("t", type);
        put(finalUrl, e);
        if (!finalUrl.equals(url)) { JSONObject r = new JSONObject(); r.put("l", finalUrl); put(url, r); }
        return new Hit(out, type);
    }

    long sizeOnDisk() {
        long s = 0; File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) s += f.length();
        return s;
    }

    /** URLs of the full offline pack (same list the desktop app ships with). */
    List<String> packUrls() {
        List<String> out = new ArrayList<>();
        try {
            JSONObject j = new JSONObject(readStream(ctx.getAssets().open("offline-index.json")));
            for (Iterator<String> it = j.keys(); it.hasNext(); ) {
                String k = it.next(); JSONObject e = j.getJSONObject(k);
                if (e.has("f")) out.add(k);
            }
        } catch (Exception ignored) {}
        return out;
    }

    interface Progress { void on(int done, int total, String note); }

    /** Downloads everything that is not saved yet. Returns number of failures. */
    int downloadPack(Progress p) {
        List<String> urls = packUrls();
        int done = 0, fail = 0, total = urls.size();
        for (String u : urls) {
            try {
                Hit h = get(u);
                if (h == null) h = fetch(u);
                if (u.contains("fonts.googleapis.com/css")) fetchFontFiles(h);
            } catch (Exception e) { fail++; }
            done++;
            if (p != null) p.on(done, total, u.substring(u.lastIndexOf('/') + 1));
        }
        return fail;
    }

    private void fetchFontFiles(Hit css) {
        try {
            String t = readFile(css.file);
            Matcher m = Pattern.compile("url\\((https://fonts\\.gstatic\\.com/[^)]+)\\)").matcher(t);
            while (m.find()) { String u = m.group(1); if (get(u) == null) fetch(u); }
        } catch (Exception ignored) {}
    }

    boolean packComplete() {
        for (String u : packUrls()) if (get(u) == null) return false;
        return true;
    }

    JSONArray missing() {
        JSONArray a = new JSONArray();
        for (String u : packUrls()) if (get(u) == null) a.put(u);
        return a;
    }

    static String readStream(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        in.close(); return b.toString("UTF-8");
    }
    static String readFile(File f) throws Exception { return readStream(new FileInputStream(f)); }
    static void writeFile(File f, byte[] data) throws Exception {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(data); }
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(f);
    }
}
