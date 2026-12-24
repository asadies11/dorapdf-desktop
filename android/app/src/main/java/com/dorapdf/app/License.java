package com.dorapdf.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;

import org.bouncycastle.math.ec.rfc8032.Ed25519;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * License client. Same server and token format as DoraPDF Desktop:
 * the server signs "this device is paid until <date>" (Ed25519), so Max works offline until then.
 */
public final class License {
    static final String API = "https://api.dorapdf.com";
    static final String BUY_URL = "https://dorapdf.com/download/#android";
    /** Public key only (same key pair as the desktop app). */
    private static final byte[] PUB = Base64.decode("UfSoohOivI/SuB7pALq+ztiExve6YGJfoRm6hFy7NdE=", Base64.DEFAULT);

    private final Context ctx;
    private final SharedPreferences sp;
    private String deviceCache;

    License(Context c) { ctx = c.getApplicationContext(); sp = ctx.getSharedPreferences("license", Context.MODE_PRIVATE); }

    @SuppressLint("HardwareIds")
    String deviceId() {
        if (deviceCache != null) return deviceCache;
        String raw = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ANDROID_ID);
        if (raw == null || raw.isEmpty()) {
            raw = sp.getString("rnd", null);
            if (raw == null) { raw = java.util.UUID.randomUUID().toString(); sp.edit().putString("rnd", raw).apply(); }
        }
        deviceCache = sha256Hex("dorapdf-android|" + raw).substring(0, 40);
        return deviceCache;
    }

    static String sha256Hex(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format("%02x", x));
            return b.toString();
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    /** Returns the token payload if the signature is valid, else null. */
    static JSONObject verify(String token) {
        try {
            if (token == null || !token.contains(".")) return null;
            String[] p = token.split("\\.");
            byte[] body = Base64.decode(p[0], Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
            byte[] sig = Base64.decode(p[1], Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
            if (sig.length != 64) return null;
            if (!Ed25519.verify(sig, 0, PUB, 0, body, 0, body.length)) return null;
            return new JSONObject(new String(body, StandardCharsets.UTF_8));
        } catch (Exception e) { return null; }
    }

    /** What the app should do right now, using only local data (works offline). */
    synchronized JSONObject status() {
        JSONObject o = new JSONObject();
        try {
            long now = System.currentTimeMillis() / 1000;
            String key = sp.getString("key", ""), token = sp.getString("token", null);
            o.put("device", deviceId()); o.put("key", key); o.put("buyUrl", BUY_URL);
            o.put("renewUrl", sp.getString("renewUrl", BUY_URL));
            o.put("plan", "free");
            if (key.isEmpty() || token == null) { o.put("state", "free"); return o; }
            JSONObject p = verify(token);
            if (p == null || !deviceId().equals(p.optString("dev"))) { o.put("state", "free"); o.put("message", "Enter your key again to turn on Max on this phone."); return o; }
            long maxSeen = sp.getLong("maxSeen", 0);
            o.put("email", p.optString("email")); o.put("product", p.optString("prod", "desktop"));
            o.put("paidUntil", p.optLong("paid") * 1000); o.put("expires", p.optLong("exp") * 1000);
            o.put("daysLeft", (long) Math.ceil((p.optLong("paid") - now) / 86400.0));
            if (maxSeen > 0 && now < maxSeen - 86400) { o.put("state", "clock"); o.put("message", "Your phone's date looks wrong. Set the correct date and time to use Max offline."); return o; }
            if (now > p.optLong("exp")) { o.put("state", "expired"); o.put("message", "Your Max plan has ended. Renew to use DoraPDF offline without ads."); return o; }
            if (now > maxSeen) sp.edit().putLong("maxSeen", now).apply();
            o.put("state", "ok"); o.put("plan", "max");
        } catch (Exception ignored) {}
        return o;
    }

    boolean isMax() { return "max".equals(status().optString("plan")); }

    private JSONObject meta() throws Exception {
        JSONObject m = new JSONObject();
        m.put("device", deviceId());
        m.put("name", (Build.MANUFACTURER + " " + Build.MODEL).trim());
        m.put("platform", "android-" + (Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "?"));
        m.put("model", Build.MODEL); m.put("os", "Android " + Build.VERSION.RELEASE);
        m.put("version", BuildConfig.VERSION_NAME);
        return m;
    }

    static JSONObject post(String path, JSONObject body) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(API + path).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(20000);
            c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream os = c.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            String txt = in == null ? "{}" : readAll(in);
            JSONObject j; try { j = new JSONObject(txt); } catch (Exception e) { j = new JSONObject(); }
            if (code >= 400) { if (!j.has("error")) j.put("error", "http_" + code); if (!j.has("message")) j.put("message", "Server error (" + code + ")."); }
            return j;
        } catch (Exception e) {
            JSONObject j = new JSONObject();
            try { j.put("error", "offline"); j.put("message", "Could not reach DoraPDF. Check your internet connection and try again."); } catch (Exception ignored) {}
            return j;
        }
    }

    static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        in.close(); return b.toString("UTF-8");
    }

    synchronized JSONObject activate(String key) {
        JSONObject out = new JSONObject();
        try {
            key = key == null ? "" : key.trim().toUpperCase();
            JSONObject b = meta(); b.put("key", key);
            JSONObject r = post("/desktop/activate", b);
            SharedPreferences.Editor e = sp.edit();
            if (r.has("renewUrl")) e.putString("renewUrl", r.optString("renewUrl"));
            String tok = r.optString("token", null);
            if (tok != null && verify(tok) != null) {
                e.putString("key", key).putString("token", tok).putLong("checked", System.currentTimeMillis()).apply();
                out = status(); out.put("ok", true); return out;
            }
            if ("expired".equals(r.optString("error"))) e.putString("key", key);
            e.apply();
            out.put("ok", false); out.put("error", r.optString("error")); out.put("message", r.optString("message", "Activation failed."));
            if (r.has("renewUrl")) out.put("renewUrl", r.optString("renewUrl"));
        } catch (Exception ex) { try { out.put("ok", false); out.put("message", String.valueOf(ex.getMessage())); } catch (Exception ignored) {} }
        return out;
    }

    /** Background refresh: picks up renewals and revocations. */
    synchronized JSONObject refresh() {
        try {
            String key = sp.getString("key", "");
            if (key.isEmpty()) return status();
            JSONObject b = meta(); b.put("key", key);
            JSONObject r = post("/desktop/refresh", b);
            SharedPreferences.Editor e = sp.edit();
            if (r.has("renewUrl")) e.putString("renewUrl", r.optString("renewUrl"));
            String tok = r.optString("token", null);
            String err = r.optString("error", "");
            if (tok != null && verify(tok) != null) e.putString("token", tok).putLong("checked", System.currentTimeMillis());
            else if (err.equals("revoked") || err.equals("not_found") || err.equals("not_activated") || err.equals("wrong_product")) e.remove("token");
            e.apply();
            JSONObject s = status();
            if (!err.isEmpty() && !err.equals("offline")) s.put("serverMessage", r.optString("message"));
            return s;
        } catch (Exception e) { return status(); }
    }

    synchronized JSONObject deactivate() {
        try {
            String key = sp.getString("key", "");
            if (!key.isEmpty()) { JSONObject b = new JSONObject(); b.put("key", key); b.put("device", deviceId()); post("/desktop/deactivate", b); }
        } catch (Exception ignored) {}
        long maxSeen = sp.getLong("maxSeen", 0);
        sp.edit().clear().putLong("maxSeen", maxSeen).apply();
        return status();
    }
}
