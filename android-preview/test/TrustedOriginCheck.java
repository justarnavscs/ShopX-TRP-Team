package in.arnx.shopxteam;
import java.net.URI;

public final class TrustedOriginCheck {
  public static void main(String[] args) {
    URI root = TrustedOrigin.parse(" HTTPS://shopx.example.test:8787/ ");
    if (!"https://shopx.example.test:8787".equals(root.toString()))throw new AssertionError("canonical address");
    if (!TrustedOrigin.includes(root,"https://SHOPX.example.test:8787/#pos"))throw new AssertionError("same origin");
    if (!TrustedOrigin.includes(TrustedOrigin.parse("https://shopx.example.test"),"https://shopx.example.test:443/api/auth/status"))throw new AssertionError("default https port");
    for (String url : new String[]{"http://shopx.example.test:8787/","https://another.example.test:8787/",
      "https://shopx.example.test:9999/","https://person@shopx.example.test:8787/","https://shopx.example.test.:8787/",
      "https://shopx.example.test:8787.evil.test/","file:///tmp/local","about:blank","https://shopx.example.test:8787@another.example.test/"}) {
      if (TrustedOrigin.includes(root,url))throw new AssertionError("unexpected navigation approval");
    }
    for (String entered : new String[]{"https://shopx.example.test:8787/signin","https://shopx.example.test/?q=x",
      "https://shopx.example.test/#pos","https://shopx.example.test:","https://shopx.example.test:080","http://shopx.example.test"}) {
      try {TrustedOrigin.parse(entered);throw new AssertionError("unexpected host approval");}
      catch(IllegalArgumentException expected){}
    }
    System.out.println("Team trusted HTTPS origin checks passed.");
  }
}
