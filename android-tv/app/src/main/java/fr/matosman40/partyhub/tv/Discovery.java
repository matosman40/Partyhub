package fr.matosman40.partyhub.tv;

import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import javax.net.ssl.SSLSocketFactory;

/** Cherche PartyHub sur le réseau local : https (port 443, Caddy) puis http (port 8282). */
final class Discovery {
    interface Listener {
        void onFound(String base);

        void onDone();
    }

    private static final int CONNECT_MS = 700;

    private final ExecutorService pool = Executors.newFixedThreadPool(48);

    void start(Listener listener) {
        List<String> hosts = neighbours();
        if (hosts.isEmpty()) {
            listener.onDone();
            return;
        }
        AtomicInteger left = new AtomicInteger(hosts.size());
        for (String host : hosts) {
            pool.execute(() -> {
                try {
                    String found = probe(host);
                    if (found != null) listener.onFound(found);
                } finally {
                    if (left.decrementAndGet() == 0) listener.onDone();
                }
            });
        }
    }

    void stop() {
        pool.shutdownNow();
    }

    private static String probe(String host) {
        if (open(host, 443) && answers("https://" + host)) return "https://" + host;
        if (open(host, 8282) && answers("http://" + host + ":8282")) return "http://" + host + ":8282";
        return null;
    }

    private static boolean answers(String base) {
        try {
            SSLSocketFactory tls = base.startsWith("https") ? Server.insecureForDiscovery() : null;
            return Server.isPartyHub(base, tls, 4000, false);
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            return false;
        }
    }

    private static boolean open(String host, int port) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), CONNECT_MS);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** Les 254 adresses autour de chaque adresse IPv4 privée de la TV. */
    private static List<String> neighbours() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface network : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!network.isUp() || network.isLoopback()) continue;
                for (InterfaceAddress address : network.getInterfaceAddresses()) {
                    InetAddress ip = address.getAddress();
                    if (!(ip instanceof Inet4Address) || !ip.isSiteLocalAddress()) continue;
                    String own = ip.getHostAddress();
                    String prefix = own.substring(0, own.lastIndexOf('.') + 1);
                    for (int i = 1; i < 255; i++) {
                        String host = prefix + i;
                        if (!host.equals(own) && !out.contains(host)) out.add(host);
                    }
                }
            }
        } catch (IOException e) {
            // Réseau indisponible : la saisie manuelle reste possible.
        }
        return out;
    }
}
