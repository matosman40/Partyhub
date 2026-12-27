package fr.matosman40.partyhub.tv;

import android.util.Base64;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Locale;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/**
 * Échanges avec un serveur PartyHub, hors de la page web : reconnaissance du serveur et certificat.
 * Toutes les méthodes bloquent : à appeler hors du fil principal.
 */
final class Server {
    private static final int MAX_BYTES = 256 * 1024;

    private Server() {
    }

    /** « 192.168.1.156 » devient « https://192.168.1.156 » ; le chemin et la barre finale sont retirés. */
    static String normalize(String typed) {
        String s = typed.trim();
        if (s.isEmpty()) return null;
        if (!s.toLowerCase(Locale.ROOT).matches("^https?://.*")) {
            s = (s.matches(".*:8282(/.*)?$") ? "http://" : "https://") + s;
        }
        try {
            URL url = new URL(s);
            if (url.getHost().isEmpty()) return null;
            String port = url.getPort() == -1 ? "" : ":" + url.getPort();
            return url.getProtocol().toLowerCase(Locale.ROOT) + "://" + url.getHost() + port;
        } catch (IOException e) {
            return null;
        }
    }

    /** Vrai si l'adresse répond et présente bien PartyHub. */
    static boolean isPartyHub(String base, SSLSocketFactory tls, int timeoutMs, boolean checkName) throws IOException {
        String health = new String(get(base + "/api/health", tls, timeoutMs, checkName, null), StandardCharsets.UTF_8);
        if (!health.replace(" ", "").contains("\"ok\":true")) return false;
        String home = new String(get(base + "/", tls, timeoutMs, checkName, null), StandardCharsets.UTF_8);
        return home.contains("<title>PartyHub");
    }

    /**
     * Certificat racine de l'installation, servi par Caddy sur /certificat/racine.crt. Il n'est rendu que
     * s'il signe réellement le certificat présenté par ce serveur ; l'utilisateur doit encore l'accepter.
     */
    static X509Certificate fetchLocalRoot(String base) throws IOException, GeneralSecurityException {
        byte[] raw = get(base + "/certificat/racine.crt", insecureForDiscovery(), 6000, false, null);
        X509Certificate root = parse(raw);
        get(base + "/api/health", trusting(root), 6000, true, null);
        return root;
    }

    /** Certificat présenté par le serveur, une fois vérifié avec la racine acceptée. */
    static byte[] verifiedLeaf(String base, X509Certificate root) throws IOException, GeneralSecurityException {
        Certificate[] leaf = new Certificate[1];
        get(base + "/api/health", trusting(root), 6000, true, leaf);
        if (leaf[0] == null) throw new SSLException("Aucun certificat présenté");
        return leaf[0].getEncoded();
    }

    static X509Certificate parse(byte[] raw) throws GeneralSecurityException {
        return (X509Certificate) CertificateFactory.getInstance("X.509")
                .generateCertificate(new ByteArrayInputStream(raw));
    }

    static X509Certificate decode(String base64) {
        if (base64 == null) return null;
        try {
            return parse(Base64.decode(base64, Base64.NO_WRAP));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return null;
        }
    }

    static String encode(X509Certificate cert) throws GeneralSecurityException {
        return Base64.encodeToString(cert.getEncoded(), Base64.NO_WRAP);
    }

    /** Début de l'empreinte SHA-256, pour comparer à l'œil. */
    static String fingerprint(X509Certificate cert) throws GeneralSecurityException {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < 8; i++) {
            if (i > 0) out.append(':');
            out.append(String.format(Locale.ROOT, "%02X", hash[i]));
        }
        return out.toString();
    }

    /** N'accepte que les certificats signés par cette racine. */
    static SSLSocketFactory trusting(X509Certificate root) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
        store.load(null, null);
        store.setCertificateEntry("partyhub", root);
        TrustManagerFactory factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        factory.init(store);
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, factory.getTrustManagers(), null);
        return context.getSocketFactory();
    }

    /**
     * Sans vérification : sert seulement à repérer un serveur et à lire son certificat racine, qui est public.
     * Rien de privé n'est envoyé, et la page n'est jamais ouverte par ce chemin.
     */
    @SuppressWarnings("CustomX509TrustManager")
    static SSLSocketFactory insecureForDiscovery() throws GeneralSecurityException {
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[]{new X509TrustManager() {
            @Override
            @SuppressWarnings("TrustAllX509TrustManager")
            public void checkClientTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            @SuppressWarnings("TrustAllX509TrustManager")
            public void checkServerTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        }}, null);
        return context.getSocketFactory();
    }

    @SuppressWarnings("BadHostnameVerifier")
    private static byte[] get(String address, SSLSocketFactory tls, int timeoutMs, boolean checkName, Certificate[] leaf)
            throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(timeoutMs);
        connection.setReadTimeout(timeoutMs);
        connection.setUseCaches(false);
        if (connection instanceof HttpsURLConnection) {
            HttpsURLConnection https = (HttpsURLConnection) connection;
            if (tls != null) https.setSSLSocketFactory(tls);
            if (!checkName) https.setHostnameVerifier((host, session) -> true);
        }
        try {
            connection.connect();
            if (leaf != null && connection instanceof HttpsURLConnection) {
                leaf[0] = ((HttpsURLConnection) connection).getServerCertificates()[0];
            }
            if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) > 0 && out.size() < MAX_BYTES) out.write(buffer, 0, n);
                return out.toByteArray();
            }
        } finally {
            connection.disconnect();
        }
    }
}
