package in.arnx.shopxteam;
import java.net.URI;
import java.util.Locale;

final class TrustedOrigin {
  static URI parse(String entered) {
    if (entered == null) throw new IllegalArgumentException();
    URI u = URI.create(entered.trim());
    if (!valid(u) || u.getRawQuery() != null || u.getRawFragment() != null ||
        !(u.getRawPath().isEmpty() || "/".equals(u.getRawPath()))) throw new IllegalArgumentException();
    String host = u.getHost().toLowerCase(Locale.ROOT);
    return URI.create("https://" + host + (port(u) == 443 ? "" : ":" + port(u)));
  }
  static boolean includes(URI root, String url) {
    try {
      URI candidate = URI.create(url);
      return valid(candidate) && root.getHost().equalsIgnoreCase(candidate.getHost()) && port(root) == port(candidate);
    } catch (Exception badUrl) { return false; }
  }
  private static boolean valid(URI u) {
    if (!"https".equalsIgnoreCase(u.getScheme()) || u.getHost() == null || u.getRawUserInfo() != null ||
        u.getHost().endsWith(".") || u.getHost().length() > 253 || port(u) < 1 || port(u) > 65535) return false;
    return (u.getHost() + (u.getPort() == -1 ? "" : ":" + u.getPort())).equalsIgnoreCase(u.getRawAuthority());
  }
  private static int port(URI u) { return u.getPort() == -1 ? 443 : u.getPort(); }
}
