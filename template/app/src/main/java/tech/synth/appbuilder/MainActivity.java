package tech.synth.appbuilder;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.drawerlayout.widget.DrawerLayout;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.navigation.NavigationView;

public class MainActivity extends AppCompatActivity {

    private WebView webView;
    private DrawerLayout drawerLayout;
    private View rootContent;
    private SwipeRefreshLayout swipeRefresh;
    private ProgressBar pageProgress;
    private View offlineView;
    private BottomNavigationView bottomNav;
    private NavigationView navigationView;
    private MaterialToolbar toolbar;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean suppressBottomNavigation = false;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] results = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Uri data = result.getData().getData();
                    if (data != null) results = new Uri[]{data};
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        drawerLayout = findViewById(R.id.drawerLayout);
        rootContent = findViewById(R.id.rootContent);
        webView = findViewById(R.id.webView);
        swipeRefresh = findViewById(R.id.swipeRefresh);
        pageProgress = findViewById(R.id.pageProgress);
        offlineView = findViewById(R.id.offlineView);
        bottomNav = findViewById(R.id.bottomNav);
        navigationView = findViewById(R.id.navigationView);
        toolbar = findViewById(R.id.topAppBar);
        Button retryButton = findViewById(R.id.retryButton);

        configureSystemBars();
        configureNativeChrome();
        configureWebView();
        configureBottomNav();
        configureDrawer();
        configureBack();

        retryButton.setOnClickListener(v -> {
            offlineView.setVisibility(View.GONE);
            webView.reload();
        });

        swipeRefresh.setColorSchemeResources(R.color.brand_secondary);
        swipeRefresh.setOnRefreshListener(() -> webView.reload());

        if (savedInstanceState == null) {
            suppressBottomNavigation = true;
            bottomNav.setSelectedItemId(R.id.nav_home);
            suppressBottomNavigation = false;
            load(BuildConfig.HOME_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    private void configureSystemBars() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        ViewCompat.setOnApplyWindowInsetsListener(drawerLayout, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            rootContent.setPadding(0, bars.top, 0, bars.bottom);
            navigationView.setPadding(0, bars.top, 0, bars.bottom);
            return insets;
        });
    }

    private void configureNativeChrome() {
        toolbar.setTitle(BuildConfig.APP_DISPLAY_NAME);
        toolbar.setSubtitle(R.string.section_home);

        toolbar.setNavigationOnClickListener(v -> drawerLayout.openDrawer(Gravity.START));

        toolbar.setOnMenuItemClickListener(item -> {
            int id = item.getItemId();
            if (id == R.id.action_cart) {
                selectAndLoad(R.id.nav_cart, BuildConfig.CART_URL);
                return true;
            }
            if (id == R.id.action_reload) {
                webView.reload();
                return true;
            }
            if (id == R.id.action_share) {
                shareCurrentPage();
                return true;
            }
            if (id == R.id.action_browser) {
                openExternal(Uri.parse(webView.getUrl() == null ? BuildConfig.BASE_URL : webView.getUrl()));
                return true;
            }
            return false;
        });

        View header = navigationView.getHeaderView(0);
        ((TextView) header.findViewById(R.id.drawerTitle)).setText(BuildConfig.APP_DISPLAY_NAME);
        ((TextView) header.findViewById(R.id.drawerSubtitle)).setText(hostOf(BuildConfig.BASE_URL));
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " SYNTH-NativeShop/0.4");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                pageProgress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                pageProgress.setProgress(newProgress);
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams) {

                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;

                try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent());
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker available.", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                offlineView.setVisibility(View.GONE);
                pageProgress.setVisibility(View.VISIBLE);
                syncNativeNavigation(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                swipeRefresh.setRefreshing(false);
                pageProgress.setVisibility(View.GONE);
                syncNativeNavigation(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUri(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUri(Uri.parse(url));
            }

            @Override
            public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error) {

                if (request.isForMainFrame()) {
                    swipeRefresh.setRefreshing(false);
                    pageProgress.setVisibility(View.GONE);
                    offlineView.setVisibility(View.VISIBLE);
                }
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
                openExternal(Uri.parse(url)));
    }

    private void configureBottomNav() {
        bottomNav.setOnItemSelectedListener(item -> {
            if (suppressBottomNavigation) return true;

            int id = item.getItemId();
            if (id == R.id.nav_home) load(BuildConfig.HOME_URL);
            else if (id == R.id.nav_shop) load(BuildConfig.SHOP_URL);
            else if (id == R.id.nav_cart) load(BuildConfig.CART_URL);
            else if (id == R.id.nav_account) load(BuildConfig.ACCOUNT_URL);
            else return false;

            return true;
        });
    }

    private void configureDrawer() {
        navigationView.setNavigationItemSelectedListener(item -> {
            int id = item.getItemId();
            drawerLayout.closeDrawer(Gravity.START);

            if (id == R.id.drawer_home) selectAndLoad(R.id.nav_home, BuildConfig.HOME_URL);
            else if (id == R.id.drawer_shop) selectAndLoad(R.id.nav_shop, BuildConfig.SHOP_URL);
            else if (id == R.id.drawer_cart) selectAndLoad(R.id.nav_cart, BuildConfig.CART_URL);
            else if (id == R.id.drawer_account) selectAndLoad(R.id.nav_account, BuildConfig.ACCOUNT_URL);
            else if (id == R.id.drawer_contact) load(BuildConfig.CONTACT_URL);
            else if (id == R.id.drawer_privacy) load(BuildConfig.PRIVACY_URL);
            else if (id == R.id.drawer_reload) webView.reload();
            else if (id == R.id.drawer_share) shareCurrentPage();
            else if (id == R.id.drawer_browser)
                openExternal(Uri.parse(webView.getUrl() == null ? BuildConfig.BASE_URL : webView.getUrl()));
            else return false;

            return true;
        });
    }

    private void configureBack() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (drawerLayout.isDrawerOpen(Gravity.START)) {
                    drawerLayout.closeDrawer(Gravity.START);
                } else if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    private void selectAndLoad(int navId, String url) {
        suppressBottomNavigation = true;
        bottomNav.setSelectedItemId(navId);
        suppressBottomNavigation = false;
        load(url);
    }

    private void syncNativeNavigation(String url) {
        if (url == null) return;

        String normalized = url.toLowerCase();
        int navId = R.id.nav_shop;
        int subtitle = R.string.section_shop;

        if (matchesUrl(url, BuildConfig.CART_URL) || normalized.contains("/cart")) {
            navId = R.id.nav_cart;
            subtitle = R.string.section_cart;
        } else if (matchesUrl(url, BuildConfig.ACCOUNT_URL) || normalized.contains("/account")) {
            navId = R.id.nav_account;
            subtitle = R.string.section_account;
        } else if (matchesUrl(url, BuildConfig.HOME_URL)) {
            navId = R.id.nav_home;
            subtitle = R.string.section_home;
        }

        suppressBottomNavigation = true;
        bottomNav.setSelectedItemId(navId);
        suppressBottomNavigation = false;
        toolbar.setSubtitle(subtitle);
    }

    private boolean matchesUrl(String actual, String expected) {
        if (actual == null || expected == null) return false;
        String a = actual.replaceAll("/+$", "");
        String e = expected.replaceAll("/+$", "");
        return a.equalsIgnoreCase(e);
    }

    private boolean handleUri(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();

        if ("http".equals(scheme) || "https".equals(scheme)) {
            return false;
        }

        if ("intent".equals(scheme)) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                startActivity(intent);
            } catch (Exception e) {
                Toast.makeText(this, "External app not available.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        if ("tel".equals(scheme) || "mailto".equals(scheme) || "sms".equals(scheme)
                || "geo".equals(scheme) || "market".equals(scheme) || "whatsapp".equals(scheme)) {
            openExternal(uri);
            return true;
        }

        return false;
    }

    private void load(String url) {
        if (url == null || url.trim().isEmpty()) return;
        offlineView.setVisibility(View.GONE);
        webView.loadUrl(url);
    }

    private String hostOf(String value) {
        try {
            Uri uri = Uri.parse(value);
            String host = uri.getHost();
            return host == null ? value : host.replaceFirst("^www\\.", "");
        } catch (Exception e) {
            return value;
        }
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No suitable app installed.", Toast.LENGTH_SHORT).show();
        }
    }

    private void shareCurrentPage() {
        String url = webView.getUrl() == null ? BuildConfig.BASE_URL : webView.getUrl();
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_TEXT, url);
        startActivity(Intent.createChooser(share, getString(R.string.menu_share)));
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
        }
        super.onDestroy();
    }
}
