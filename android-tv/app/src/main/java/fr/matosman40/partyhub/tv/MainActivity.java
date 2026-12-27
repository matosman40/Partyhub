package fr.matosman40.partyhub.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.SSLException;

/**
 * Écran principal de PartyHub sur une télévision : trouve le serveur, ouvre son site en plein écran
 * et traduit la télécommande. Les jeux, les salles et les QR codes restent ceux du serveur.
 */
public final class MainActivity extends Activity {
    private static final String PREF_BASE = "base";
    private static final String PREF_ROOT = "root";
    /** Largeur de mise en page : l'écran principal de PartyHub est dessiné pour un grand écran. */
    private static final int LAYOUT_WIDTH = 1600;
    private static final int RETRY_MS = 6000;

    private static final int NIGHT = Color.rgb(20, 18, 46);
    private static final int PANEL = Color.rgb(30, 27, 78);
    private static final int SUN = Color.rgb(255, 212, 59);
    private static final int PAPER = Color.rgb(241, 236, 223);
    private static final int MUTED = Color.rgb(179, 172, 219);

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newCachedThreadPool();

    private SharedPreferences prefs;
    private FrameLayout root;
    private WebView web;
    private CursorView cursor;
    private Discovery discovery;
    private String script;

    private String base;
    private X509Certificate localRoot;
    private volatile byte[] acceptedLeaf;
    private volatile boolean textFocused;
    private boolean cursorMode;
    private boolean pageFailed;
    private boolean backLongPressed;
    private AlertDialog dialog;
    private final Runnable retry = this::openPage;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("partyhub", MODE_PRIVATE);
        script = readAsset("tv.js");
        root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT);
        setContentView(root);
        base = prefs.getString(PREF_BASE, null);
        localRoot = Server.decode(prefs.getString(PREF_ROOT, null));
        if (base == null) showSetup();
        else openPage();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @SuppressWarnings("deprecation") // Seule méthode disponible sur toutes les versions visées.
    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // La musique et les sons s'arrêtent quand la TV affiche autre chose.
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        stopDiscovery();
        io.shutdownNow();
        closeWeb();
        super.onDestroy();
    }

    // ---------------------------------------------------------------- Choix du serveur

    private void showSetup() {
        main.removeCallbacks(retry);
        closeWeb();
        LinearLayout page = page("PartyHub TV", "Allumez votre serveur PartyHub, puis choisissez-le ci-dessous.");
        TextView status = text("Recherche sur le réseau local…", 18, MUTED);
        page.addView(status, spaced(20));
        LinearLayout found = new LinearLayout(this);
        found.setOrientation(LinearLayout.VERTICAL);
        page.addView(found, spaced(8));

        page.addView(text("Ou saisissez son adresse :", 18, PAPER), spaced(20));
        EditText field = new EditText(this);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        field.setImeOptions(EditorInfo.IME_ACTION_GO);
        field.setHint("192.168.1.10");
        field.setHintTextColor(MUTED);
        field.setTextColor(PAPER);
        field.setTextSize(20);
        field.setPadding(dp(16), dp(12), dp(16), dp(12));
        field.setBackground(background(PANEL));
        field.setOnFocusChangeListener((v, focused) -> field.setTextColor(focused ? NIGHT : PAPER));
        if (base != null) field.setText(base);
        page.addView(field, spaced(8));
        Button connect = button("Se connecter");
        connect.setOnClickListener(v -> connectTyped(field, status));
        field.setOnEditorActionListener((v, action, event) -> {
            if (action != EditorInfo.IME_ACTION_GO) return false;
            connectTyped(field, status);
            return true;
        });
        page.addView(connect, spaced(12));
        Button again = button("Relancer la recherche");
        again.setOnClickListener(v -> search(status, found));
        page.addView(again, spaced(8));
        connect.requestFocus();
        search(status, found);
    }

    private void connectTyped(EditText field, TextView status) {
        String typed = Server.normalize(field.getText().toString());
        if (typed == null) {
            status.setText("Saisissez l’adresse du serveur, par exemple 192.168.1.10.");
            return;
        }
        connect(typed, status);
    }

    private void search(TextView status, LinearLayout found) {
        stopDiscovery();
        found.removeAllViews();
        status.setText("Recherche sur le réseau local…");
        Discovery current = new Discovery();
        discovery = current;
        current.start(new Discovery.Listener() {
            @Override
            public void onFound(String address) {
                main.post(() -> {
                    if (discovery != current) return;
                    Button choice = button("▶  " + address);
                    choice.setOnClickListener(v -> connect(address, status));
                    found.addView(choice, spaced(8));
                    status.setText("Serveur trouvé :");
                    if (found.getChildCount() == 1) choice.requestFocus();
                });
            }

            @Override
            public void onDone() {
                main.post(() -> {
                    if (discovery != current || found.getChildCount() > 0) return;
                    status.setText("Aucun serveur trouvé. Vérifiez que la TV et le serveur sont sur le même réseau.");
                });
            }
        });
    }

    private void stopDiscovery() {
        if (discovery != null) discovery.stop();
        discovery = null;
    }

    /** Vérifie l'adresse. Un certificat local inconnu est présenté à l'utilisateur, qui décide. */
    private void connect(String address, TextView status) {
        status.setText("Connexion à " + address + "…");
        io.execute(() -> {
            try {
                if (Server.isPartyHub(address, null, 6000, true)) main.post(() -> save(address, null));
                else main.post(() -> status.setText("Cette adresse répond, mais ce n’est pas PartyHub."));
            } catch (SSLException e) {
                askTrust(address, status);
            } catch (IOException | RuntimeException e) {
                main.post(() -> status.setText("Connexion impossible à " + address + ". Vérifiez l’adresse et le serveur."));
            }
        });
    }

    private void askTrust(String address, TextView status) {
        try {
            X509Certificate cert = Server.fetchLocalRoot(address);
            String print = Server.fingerprint(cert);
            main.post(() -> {
                if (isFinishing()) return;
                show(new AlertDialog.Builder(this)
                        .setTitle("Faire confiance à ce serveur ?")
                        .setMessage(address + " utilise le certificat local de PartyHub.\n\n"
                                + "Acceptez s’il s’agit bien de votre serveur. La TV refusera ensuite tout autre certificat.\n\n"
                                + "Empreinte : " + print + "…")
                        .setPositiveButton("Faire confiance", (d, w) -> save(address, cert))
                        .setNegativeButton("Annuler", (d, w) -> status.setText("Connexion annulée.")));
            });
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            main.post(() -> status.setText("Le certificat de " + address + " n’a pas pu être vérifié."));
        }
    }

    private void save(String address, X509Certificate cert) {
        try {
            prefs.edit()
                    .putString(PREF_BASE, address)
                    .putString(PREF_ROOT, cert == null ? null : Server.encode(cert))
                    .apply();
        } catch (GeneralSecurityException e) {
            return;
        }
        stopDiscovery();
        base = address;
        localRoot = cert;
        acceptedLeaf = null;
        openPage();
    }

    // ---------------------------------------------------------------- Page PartyHub

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void openPage() {
        main.removeCallbacks(retry);
        closeWeb();
        root.removeAllViews();
        pageFailed = false;
        web = new WebView(this);
        web.setBackgroundColor(NIGHT);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // « Android TV » : PartyHub reconnaît une télévision et adapte la taille des textes.
        settings.setUserAgentString(settings.getUserAgentString() + " Android TV PartyHubTV/1.0");
        web.addJavascriptInterface(new Bridge(), "PartyHubTV");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Client());
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        cursor = new CursorView(this);
        root.addView(cursor, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setCursorMode(false);
        web.requestFocus();
        web.loadUrl(base + "/");
    }

    private void closeWeb() {
        textFocused = false;
        if (web == null) return;
        WebView old = web;
        web = null;
        root.removeView(old);
        old.stopLoading();
        old.destroy();
    }

    private void inject(WebView view) {
        if (view != web || pageFailed || script == null) return;
        float widthDp = view.getWidth() / getResources().getDisplayMetrics().density;
        if (widthDp <= 0) return;
        String scale = String.format(Locale.ROOT, "%.4f", widthDp / LAYOUT_WIDTH);
        view.evaluateJavascript("window.__phtvWidth=" + LAYOUT_WIDTH + ";window.__phtvScale=" + scale + ";" + script, null);
    }

    private void showFailure(String reason, boolean certificate) {
        if (pageFailed) return;
        pageFailed = true;
        // La page fautive est fermée après le retour du rappel qui a signalé l'erreur.
        main.post(() -> {
            closeWeb();
            LinearLayout page = page(certificate ? "Certificat refusé" : "Serveur injoignable", reason);
            page.addView(text(base, 18, SUN), spaced(12));
            Button again = button("Réessayer");
            again.setOnClickListener(v -> openPage());
            page.addView(again, spaced(24));
            Button change = button("Choisir un autre serveur");
            change.setOnClickListener(v -> showSetup());
            page.addView(change, spaced(8));
            again.requestFocus();
            if (!certificate) main.postDelayed(retry, RETRY_MS);
        });
    }

    /** Appelé par tv.js : un champ de texte a la sélection. */
    private final class Bridge {
        @JavascriptInterface
        public void textFocus(boolean focused) {
            textFocused = focused;
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            Uri target = request.getUrl();
            Uri home = Uri.parse(base);
            if (home.getScheme().equals(target.getScheme()) && home.getAuthority().equals(target.getAuthority())) {
                return false;
            }
            Toast.makeText(MainActivity.this, "Ce lien s’ouvre depuis un téléphone ou un ordinateur.", Toast.LENGTH_LONG).show();
            return true;
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            inject(view);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            inject(view);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (view != web || !request.isForMainFrame()) return;
            showFailure("Vérifiez qu’il est allumé et que la TV est sur le même réseau. Nouvel essai automatique.", false);
        }

        @Override
        @SuppressLint("WebViewClientOnReceivedSslError") // Accepté uniquement si la racine enregistrée le signe.
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            byte[] leaf = SslCertificate.saveState(error.getCertificate()).getByteArray("x509-certificate");
            X509Certificate trusted = localRoot;
            String host = Uri.parse(error.getUrl()).getHost();
            boolean ours = host != null && host.equals(Uri.parse(base).getHost());
            if (!ours) {
                handler.cancel();
                return;
            }
            if (trusted == null || leaf == null) {
                handler.cancel();
                refuseCertificate(view);
                return;
            }
            if (Arrays.equals(leaf, acceptedLeaf)) {
                handler.proceed();
                return;
            }
            String address = base;
            io.execute(() -> {
                boolean valid;
                boolean offline = false;
                try {
                    byte[] checked = Server.verifiedLeaf(address, trusted);
                    valid = Arrays.equals(leaf, checked);
                    if (valid) acceptedLeaf = checked;
                } catch (SSLException | GeneralSecurityException e) {
                    valid = false;
                } catch (IOException | RuntimeException e) {
                    valid = false;
                    offline = true;
                }
                boolean ok = valid;
                boolean unreachable = offline;
                main.post(() -> {
                    if (ok) {
                        handler.proceed();
                        return;
                    }
                    handler.cancel();
                    if (view != web) return;
                    if (unreachable) showFailure("Le serveur ne répond pas. Nouvel essai automatique.", false);
                    else refuseCertificate(view);
                });
            });
        }

        private void refuseCertificate(WebView view) {
            if (view != web) return;
            showFailure("Le certificat du serveur a changé. Si vous avez réinstallé PartyHub, choisissez à nouveau le serveur.", true);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Mémoire saturée sur une petite box : la page est rouverte au lieu de fermer l'application.
            if (view == web) main.post(MainActivity.this::openPage);
            return true;
        }
    }

    // ---------------------------------------------------------------- Télécommande

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
        if (web == null) return super.dispatchKeyEvent(event);

        if (code == KeyEvent.KEYCODE_BACK) {
            if (down) {
                if (event.getRepeatCount() == 0) backLongPressed = false;
                else if (event.isLongPress() && !backLongPressed) {
                    backLongPressed = true;
                    showMenu();
                }
            } else if (!backLongPressed && !event.isCanceled()) goBack();
            return true;
        }
        if (code == KeyEvent.KEYCODE_MENU) {
            if (!down) showMenu();
            return true;
        }
        if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
            if (!down) setCursorMode(!cursorMode);
            return true;
        }
        if (cursorMode && cursorKey(event, down)) return true;
        if (code == KeyEvent.KEYCODE_DPAD_CENTER && textFocused) {
            if (!down) {
                InputMethodManager keyboard = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                WebView view = web;
                view.evaluateJavascript("window.__phtv&&window.__phtv.edit()", done ->
                        main.postDelayed(() -> {
                            if (view == web) keyboard.showSoftInput(view, 0);
                        }, 80));
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    private void goBack() {
        WebView view = web;
        view.evaluateJavascript("!!(window.__phtv&&window.__phtv.back())", handled -> {
            if (view != web || "true".equals(handled)) return;
            String path = view.getUrl() == null ? null : Uri.parse(view.getUrl()).getPath();
            if (path != null && path.startsWith("/tv/")) {
                show(new AlertDialog.Builder(this)
                        .setTitle("Quitter l’écran de la salle ?")
                        .setMessage("La partie en cours ne s’affichera plus sur la TV.")
                        .setPositiveButton("Rester", null)
                        .setNegativeButton("Quitter", (d, w) -> {
                            if (web != null) web.loadUrl(base + "/");
                        }));
            } else if (path != null && !path.equals("/")) {
                if (view.canGoBack()) view.goBack();
                else view.loadUrl(base + "/");
            } else showMenu();
        });
    }

    private void showMenu() {
        String[] items = {
                cursorMode ? "Revenir aux flèches" : "Utiliser un pointeur",
                "Recharger la page", "Accueil de PartyHub", "Changer de serveur", "Fermer l’application"};
        show(new AlertDialog.Builder(this).setTitle("PartyHub TV").setItems(items, (d, which) -> {
            if (web == null) return;
            if (which == 0) setCursorMode(!cursorMode);
            else if (which == 1) web.reload();
            else if (which == 2) web.loadUrl(base + "/");
            else if (which == 3) showSetup();
            else finish();
        }));
    }

    private void show(AlertDialog.Builder builder) {
        if (isFinishing()) return;
        if (dialog != null) dialog.dismiss();
        dialog = builder.show();
    }

    private void setCursorMode(boolean on) {
        cursorMode = on;
        cursor.setVisibility(on ? View.VISIBLE : View.GONE);
        if (on) Toast.makeText(this, "Pointeur : flèches pour bouger, OK pour cliquer.", Toast.LENGTH_LONG).show();
    }

    private boolean cursorKey(KeyEvent event, boolean down) {
        // Le pointeur accélère tant que la flèche reste enfoncée.
        float step = dp(Math.min(36, 8 + 3 * event.getRepeatCount()));
        switch (event.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_LEFT:
                if (down) cursor.moveBy(-step, 0);
                return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (down) cursor.moveBy(step, 0);
                return true;
            case KeyEvent.KEYCODE_DPAD_UP:
                if (down) moveOrScroll(-step);
                return true;
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (down) moveOrScroll(step);
                return true;
            case KeyEvent.KEYCODE_DPAD_CENTER:
                if (!down) tap();
                return true;
            default:
                return false;
        }
    }

    private void moveOrScroll(float dy) {
        boolean edge = dy < 0 ? cursor.y <= 0 : cursor.y >= cursor.getHeight() - 1;
        if (edge) web.evaluateJavascript("window.scrollBy(0," + (dy < 0 ? -160 : 160) + ")", null);
        else cursor.moveBy(0, dy);
    }

    private void tap() {
        long now = SystemClock.uptimeMillis();
        MotionEvent press = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, cursor.x, cursor.y, 0);
        web.dispatchTouchEvent(press);
        press.recycle();
        WebView view = web;
        main.postDelayed(() -> {
            if (view != web) return;
            MotionEvent release = MotionEvent.obtain(now, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, cursor.x, cursor.y, 0);
            view.dispatchTouchEvent(release);
            release.recycle();
        }, 60);
    }

    // ---------------------------------------------------------------- Éléments d'interface

    private LinearLayout page(String title, String subtitle) {
        root.removeAllViews();
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_VERTICAL);
        int side = Math.max(dp(48), (getResources().getDisplayMetrics().widthPixels - dp(620)) / 2);
        column.setPadding(side, dp(28), side, dp(28));
        TextView heading = text(title, 36, SUN);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        column.addView(heading);
        column.addView(text(subtitle, 18, PAPER), spaced(8));
        scroll.addView(column);
        root.addView(scroll, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return column;
    }

    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    private Button button(String label) {
        Button view = new Button(this);
        view.setText(label);
        view.setAllCaps(false);
        view.setTextSize(18);
        view.setStateListAnimator(null);
        view.setTextColor(new android.content.res.ColorStateList(
                new int[][]{{android.R.attr.state_focused}, {}}, new int[]{NIGHT, PAPER}));
        view.setBackground(background(PANEL));
        view.setPadding(dp(16), dp(10), dp(16), dp(10));
        return view;
    }

    private StateListDrawable background(int color) {
        StateListDrawable states = new StateListDrawable();
        GradientDrawable focused = new GradientDrawable();
        focused.setCornerRadius(dp(8));
        focused.setColor(SUN);
        GradientDrawable normal = new GradientDrawable();
        normal.setCornerRadius(dp(8));
        normal.setColor(color);
        normal.setStroke(dp(1), MUTED);
        states.addState(new int[]{android.R.attr.state_focused}, focused);
        states.addState(new int[]{}, normal);
        return states;
    }

    private LinearLayout.LayoutParams spaced(int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(top);
        return params;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }
}
