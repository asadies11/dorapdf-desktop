package com.dorapdf.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;

import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * DoraPDF for Android.
 *  - The site's tools are bundled in the app (assets/site) and served from https://dorapdf.app/.
 *  - Free mode: needs internet, shows ads (AdMob banner + an occasional interstitial after a download).
 *  - Max (license key): works offline, no ads.
 */
public class MainActivity extends Activity {
    static final String HOST = "dorapdf.app";
    static final String HOME = "https://" + HOST + "/";
    private static final Pattern CACHE_FIRST = Pattern.compile("(^|\\.)(cdn\\.jsdelivr\\.net|cdnjs\\.cloudflare\\.com|unpkg\\.com|huggingface\\.co|hf\\.co|xethub\\.hf\\.co|fonts\\.googleapis\\.com|fonts\\.gstatic\\.com|tessdata\\.projectnaptha\\.com|raw\\.githubusercontent\\.com)$");
    private static final Pattern NETWORK_FIRST = Pattern.compile("(^|\\.)(open\\.er-api\\.com)$");
    private static final Pattern BLOCK = Pattern.compile("(^|\\.)(googlesyndication\\.com|googletagmanager\\.com|google-analytics\\.com|doubleclick\\.net|cloudflareinsights\\.com|paddle\\.com|adtrafficquality\\.google)$");
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css"); MIME.put("json", "application/json"); MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png"); MIME.put("ico", "image/x-icon"); MIME.put("jpg", "image/jpeg"); MIME.put("webp", "image/webp");
        MIME.put("woff2", "font/woff2"); MIME.put("wasm", "application/wasm"); MIME.put("txt", "text/plain");
    }

    WebView web;
    License license;
    Mirror mirror;
    Bridge bridge;
    private FrameLayout adBox;
    private AdView banner;
    private InterstitialAd interstitial;
    private long lastInterstitial = 0;
    private boolean adsReady = false;
    final ExecutorService io = Executors.newFixedThreadPool(4);
    final Handler ui = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;
    private boolean lastMax, lastOnline;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        license = new License(this);
        mirror = new Mirror(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0B0710"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0B0710"));
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        adBox = new FrameLayout(this);
        adBox.setBackgroundColor(Color.parseColor("#0B0710"));
        root.addView(adBox, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " DoraPDF-Android/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        bridge = new Bridge(this);
        web.addJavascriptInterface(bridge, "DoraAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            if (url.startsWith("http")) openExternal(url);
        });

        lastMax = license.isMax();
        setLauncherIcon(lastMax);
        lastOnline = isOnline();
        web.loadUrl(HOME);
        applyAds();
        watchNetwork();
        // pick up renewals / revocations in the background
        io.execute(() -> { if (isOnline()) { license.refresh(); ui.post(this::planMaybeChanged); } });
    }

    // ------------------------------------------------------------------ plan / network
    boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network n = cm.getActiveNetwork();
        NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return;
        cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
            @Override public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities nc) { ui.post(MainActivity.this::networkChanged); }
            @Override public void onLost(@NonNull Network network) { ui.postDelayed(MainActivity.this::networkChanged, 400); }
        });
    }

    private void networkChanged() {
        boolean on = isOnline();
        if (on == lastOnline) return;
        lastOnline = on;
        if (!lastMax) web.loadUrl(HOME);           // free mode: switch between the tools and the offline page
        else web.evaluateJavascript("window.dispatchEvent(new Event('" + (on ? "online" : "offline") + "'))", null);
        if (on) io.execute(() -> { license.refresh(); ui.post(this::planMaybeChanged); });
        applyAds();
    }

    /** Call after activate / deactivate / refresh. Reloads when Free <-> Max changes. */
    void planMaybeChanged() {
        boolean max = license.isMax();
        if (max != lastMax) { lastMax = max; web.loadUrl(HOME); }
        applyAds();
        setLauncherIcon(max);
    }

    /** Golden launcher icon while Max is active. */
    private void setLauncherIcon(boolean max) {
        try {
            android.content.pm.PackageManager pm = getPackageManager();
            android.content.ComponentName free = new android.content.ComponentName(this, getPackageName() + ".LauncherFree");
            android.content.ComponentName gold = new android.content.ComponentName(this, getPackageName() + ".LauncherMax");
            int on = android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED, off = android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
            boolean goldOn = pm.getComponentEnabledSetting(gold) == on;
            if (goldOn == max) return;
            pm.setComponentEnabledSetting(max ? gold : free, on, android.content.pm.PackageManager.DONT_KILL_APP);
            pm.setComponentEnabledSetting(max ? free : gold, off, android.content.pm.PackageManager.DONT_KILL_APP);
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ ads (free mode only)
    private void applyAds() {
        boolean show = !lastMax && isOnline();
        if (!show) {
            adBox.setVisibility(View.GONE);
            if (banner != null) { adBox.removeAllViews(); banner.destroy(); banner = null; }
            interstitial = null;
            return;
        }
        adBox.setVisibility(View.VISIBLE);
        if (!adsReady) { adsReady = true; MobileAds.initialize(this, st -> ui.post(this::loadAds)); return; }
        loadAds();
    }

    private void loadAds() {
        if (lastMax) return;
        if (banner == null) {
            banner = new AdView(this);
            banner.setAdUnitId(BuildConfig.ADMOB_BANNER);
            int w = (int) (getResources().getDisplayMetrics().widthPixels / getResources().getDisplayMetrics().density);
            banner.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(this, w));
            adBox.removeAllViews();
            adBox.addView(banner, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
            banner.setAdListener(new AdListener() { @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { } });
            banner.loadAd(new AdRequest.Builder().build());
        }
        if (interstitial == null) {
            InterstitialAd.load(this, BuildConfig.ADMOB_INTERSTITIAL, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull InterstitialAd ad) { interstitial = ad; }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { interstitial = null; }
            });
        }
    }

    /** After a file is saved: at most one full-screen ad every 3 minutes, free mode only. */
    void maybeInterstitial() {
        if (lastMax || interstitial == null) return;
        long now = System.currentTimeMillis();
        if (now - lastInterstitial < 180_000) return;
        lastInterstitial = now;
        InterstitialAd ad = interstitial; interstitial = null;
        ad.show(this);
        ui.postDelayed(this::loadAds, 2000);
    }

    // ------------------------------------------------------------------ helpers
    void openExternal(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException ignored) {}
    }

    void js(String code) { ui.post(() -> web.evaluateJavascript(code, null)); }

    private static WebResourceResponse resp(String type, InputStream data) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cross-Origin-Resource-Policy", "cross-origin");
        h.put("Cache-Control", "no-cache");
        String mime = type, enc = null;
        int i = type.indexOf(';');
        if (i > 0) { mime = type.substring(0, i).trim(); String rest = type.substring(i + 1).trim().toLowerCase(Locale.ROOT); if (rest.startsWith("charset=")) enc = rest.substring(8); }
        return new WebResourceResponse(mime, enc, 200, "OK", h, data);
    }

    private static WebResourceResponse status(int code, String reason) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("text/plain", "utf-8", code, reason, h, new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse asset(String path) {
        try {
            String ext = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
            String type = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
            if (type.startsWith("text/") || type.equals("application/json")) type += "; charset=utf-8";
            return resp(type, getAssets().open(path));
        } catch (Exception e) { return status(404, "Not Found"); }
    }

    private WebResourceResponse page() {
        boolean max = license.isMax();
        if (!max && !isOnline()) return asset("ui/offline.html");
        try {
            String html = Mirror.readStream(getAssets().open("site/index.html"));
            String head = "<script src=\"/android/shim.js\"></script><link rel=\"stylesheet\" href=\"/android/android.css\">";
            String tail = "<script src=\"/android/android.js\"></script>";
            html = html.replaceFirst("<head>", "<head>" + head);
            int k = html.lastIndexOf("</body>");
            html = k > 0 ? html.substring(0, k) + tail + html.substring(k) : html + tail;
            return resp("text/html; charset=utf-8", new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) { return status(500, "Error"); }
    }

    // ------------------------------------------------------------------ web client
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            String host = u.getHost() == null ? "" : u.getHost();
            String scheme = u.getScheme() == null ? "" : u.getScheme();
            if (!"https".equals(scheme)) return null;
            String url = u.toString();

            if (HOST.equals(host)) {
                String p = u.getPath() == null ? "/" : u.getPath();
                if (p.startsWith("/android/")) return asset("android/" + p.substring(9));
                if (p.startsWith("/_offline")) return asset("ui/offline.html");
                String rel = p.replaceAll("^/+", "");
                if (rel.isEmpty() || !rel.contains(".") || rel.endsWith("/") || rel.equals("index.html")) return page();
                if (rel.contains("..")) return status(403, "Forbidden");
                return asset("site/" + rel);
            }
            if (!"GET".equals(req.getMethod())) return null;
            if (BLOCK.matcher(host).find()) return status(204, "No Content");
            if ("api.dorapdf.com".equals(host) && url.matches(".*/(hit|reviews|config|me)\\b.*")) return status(204, "No Content");

            if (NETWORK_FIRST.matcher(host).find()) {
                if (isOnline()) { try { Mirror.Hit h = mirror.fetch(url); return resp(h.type, new FileInputStream(h.file)); } catch (Exception ignored) {} }
                Mirror.Hit h = mirror.get(url);
                try { return h != null ? resp(h.type, new FileInputStream(h.file)) : status(503, "Offline"); } catch (Exception e) { return status(503, "Offline"); }
            }
            if (CACHE_FIRST.matcher(host).find()) {
                try {
                    Mirror.Hit h = mirror.get(url);
                    if (h == null) {
                        if (!isOnline()) return status(503, "Offline");
                        h = mirror.fetch(url);
                    }
                    return resp(h.type, new FileInputStream(h.file));
                } catch (Exception e) { return status(503, "Offline"); }
            }
            return null;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (HOST.equals(u.getHost())) return false;
            String sc = u.getScheme() == null ? "" : u.getScheme();
            if (sc.startsWith("http") || sc.equals("mailto") || sc.equals("tel") || sc.equals("intent")) { openExternal(u.toString()); return true; }
            return false;
        }
    }

    // ------------------------------------------------------------------ file picker & permissions
    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (fileCb != null) fileCb.onReceiveValue(null);
            fileCb = cb;
            try {
                Intent i = p.createIntent();
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                String[] types = p.getAcceptTypes();
                if (types == null || types.length == 0 || (types.length == 1 && types[0].isEmpty())) i.setType("*/*");
                else if (types.length > 1 || types[0].startsWith(".")) { i.setType("*/*"); }
                startActivityForResult(Intent.createChooser(i, "Choose file"), 41);
            } catch (Exception e) { fileCb = null; return false; }
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            List<String> need = new ArrayList<>();
            for (String res : r.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.CAMERA);
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.RECORD_AUDIO);
            }
            if (need.isEmpty()) { r.grant(r.getResources()); return; }
            pendingPerm = r;
            requestPermissions(need.toArray(new String[0]), 42);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, @NonNull String[] perms, @NonNull int[] res) {
        if (code == 42 && pendingPerm != null) {
            boolean ok = true; for (int x : res) ok &= x == PackageManager.PERMISSION_GRANTED;
            if (ok) pendingPerm.grant(pendingPerm.getResources()); else pendingPerm.deny();
            pendingPerm = null;
        }
        if (code == 43) bridge.onStoragePermission(res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED);
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == 41 && fileCb != null) {
            Uri[] out = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount(); out = new Uri[n];
                    for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) out = new Uri[]{data.getData()};
            }
            fileCb.onReceiveValue(out); fileCb = null;
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.__doraBack&&window.__doraBack())||false", v -> {
            if ("true".equals(v)) return;
            if (web.canGoBack()) web.goBack(); else MainActivity.super.onBackPressed();
        });
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); if (banner != null) banner.resume(); }
    @Override protected void onPause() { if (banner != null) banner.pause(); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { if (banner != null) banner.destroy(); web.destroy(); io.shutdownNow(); super.onDestroy(); }
}
