package in.arnx.shopxteam;

import android.app.Activity;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class MainActivity extends Activity {
  private static final int INK=0xff123735, MUTED=0xff496460, PAPER=0xfff4f8f7;
  private URI origin;
  private WebView web;
  private TextView state;
  private LinearLayout root, workspace;
  private int epoch;
  private int dp(int n) { return (int)(getResources().getDisplayMetrics().density*n + 0.5f); }
  private String hostSaved() { return getPreferences(MODE_PRIVATE).getString("teamOrigin",""); }
  private TextView label(String text,int size,boolean strong) {
    TextView view=new TextView(this);view.setText(text);view.setTextSize(size);
    view.setTextColor(strong?INK:MUTED);
    if (strong) view.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    return view;
  }
  private void show(View content) {
    root=new LinearLayout(this);root.setBackgroundColor(PAPER);root.setOrientation(LinearLayout.VERTICAL);
    root.addView(content,new LinearLayout.LayoutParams(-1,-1));
    root.setOnApplyWindowInsetsListener((v,insets)->{
      if (Build.VERSION.SDK_INT>=30) {
        Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
        v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
      } else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
      return insets;
    });
    setContentView(root);
    root.requestApplyInsets();
  }
  @Override public void onCreate(Bundle saved) {
    super.onCreate(saved); connectScreen("");
    if (!hostSaved().isEmpty()) check(hostSaved());
  }
  private void disposeBrowser() {
    if(web==null)return;
    WebView old=web;web=null;workspace.removeView(old);old.stopLoading();old.destroy();
  }
  private void connectScreen(String reason) {
    epoch++;disposeBrowser();
    ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);
    LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);
    panel.setPadding(dp(24),dp(28),dp(24),dp(24));scroll.addView(panel);
    TextView heading=label("ShopX TRP Team",29,true); panel.addView(heading);
    TextView description=label("Connect to your team’s existing server. Ask the owner for its trusted HTTPS address.",16,false);
    description.setPadding(0,dp(12),0,dp(22));panel.addView(description);
    TextView addressLabel=label("Team server address",14,true); panel.addView(addressLabel);
    EditText address=new EditText(this);address.setId(View.generateViewId());addressLabel.setLabelFor(address.getId());
    address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
    address.setSingleLine(true);address.setImeOptions(EditorInfo.IME_ACTION_GO);
    address.setHint("https://shop.example.com:8787");address.setText(hostSaved());
    panel.addView(address,new LinearLayout.LayoutParams(-1,-2));
    Button go=new Button(this);go.setText("Connect securely");go.setMinHeight(dp(52));panel.addView(go);
    state=label(reason,15,false);state.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    state.setPadding(0,dp(12),0,0);panel.addView(state);
    go.setOnClickListener(v->check(address.getText().toString()));
    address.setOnEditorActionListener((v,action,e)->{
      if(action!=EditorInfo.IME_ACTION_GO)return false;
      check(address.getText().toString());return true;
    });
    show(scroll);
  }
  private void check(String value) {
    final URI requested;
    try {requested=TrustedOrigin.parse(value);} catch (Exception invalid) {
      epoch++;state.setText("Enter an HTTPS server address, without a sign-in path, username, or password.");return;
    }
    final int attempt=++epoch;
    state.setText("Checking the server’s secure connection…");
    new Thread(()->{
      String problem=probe(requested);
      runOnUiThread(()->{
        if(attempt!=epoch||isFinishing()||isDestroyed())return;
        if(problem!=null){state.setText(problem);return;}
        if(!hostSaved().isEmpty()&&!hostSaved().equals(requested.toString())){
          state.setText("Switching host and clearing this app’s old sign-in…");
          CookieManager.getInstance().removeAllCookies(done->{
            if(attempt==epoch&&!isFinishing()&&!isDestroyed())rememberAndOpen(requested);
          });
        } else rememberAndOpen(requested);
      });
    },"shopx-team-connect").start();
  }
  private static String probe(URI origin) {
    HttpsURLConnection conn=null;
    try {
      conn=(HttpsURLConnection)origin.resolve("/api/auth/status").toURL().openConnection();
      conn.setConnectTimeout(8000);conn.setReadTimeout(8000);conn.setInstanceFollowRedirects(false);
      conn.setRequestProperty("Accept","application/json");
      if(conn.getResponseCode()!=200||conn.getContentType()==null||
          !conn.getContentType().toLowerCase(java.util.Locale.ROOT).startsWith("application/json"))
        return "This is not a reachable ShopX Team server. Check the address with the owner.";
      try(InputStream input=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
        byte[] buf=new byte[1024];int n;
        while((n=input.read(buf))!=-1){if(out.size()+n>4096)return "Unexpected response from this server.";out.write(buf,0,n);}
        JSONObject status=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
        if(!(status.opt("initialized") instanceof Boolean)||!(status.opt("signedIn") instanceof Boolean))
          return "This server did not return ShopX Team status.";
        return status.getBoolean("initialized") ? null : "The owner must finish initial setup on the Team host first.";
      }
    } catch(javax.net.ssl.SSLException certificate) {
      return "Android could not verify this server’s HTTPS certificate. Ask the owner to fix the secure connection.";
    } catch(Exception failed) {
      return "Could not reach the Team host. Check that it is running and your phone can reach its network.";
    } finally {if(conn!=null)conn.disconnect();}
  }
  private void rememberAndOpen(URI target) {
    origin=target;getPreferences(MODE_PRIVATE).edit().putString("teamOrigin",origin.toString()).apply();
    disposeBrowser(); workspace=new LinearLayout(this);workspace.setOrientation(LinearLayout.VERTICAL);
    LinearLayout bar=new LinearLayout(this);bar.setPadding(dp(14),dp(4),dp(8),dp(4));bar.setGravity(Gravity.CENTER_VERTICAL);
    TextView site=label(origin.toString(),13,true);site.setMaxLines(1);site.setEllipsize(android.text.TextUtils.TruncateAt.END);
    bar.addView(site,new LinearLayout.LayoutParams(0,-2,1));
    Button change=new Button(this);change.setText("Server");bar.addView(change);
    change.setOnClickListener(v->connectScreen("Changing to a different server signs you out of this app."));
    workspace.addView(bar);
    final URI locked=origin;
    web=new WebView(this);
    WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
    settings.setAllowContentAccess(false);settings.setAllowFileAccess(false);
    settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);
    WebView.setWebContentsDebuggingEnabled(false);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request) {
        return !TrustedOrigin.includes(locked,request.getUrl().toString());
      }
      @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request) {
        String url=request.getUrl().toString(), scheme=request.getUrl().getScheme();
        return TrustedOrigin.includes(locked,url)||"data".equals(scheme)||"blob".equals(scheme) ? null
          : new WebResourceResponse("text/plain","UTF-8",403,"Blocked",java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
      }
      @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap favicon) {
        if(w==web&&!TrustedOrigin.includes(locked,url)){w.stopLoading();connectScreen("Blocked a page outside the configured Team server.");}
      }
      @Override public void onReceivedSslError(WebView w,SslErrorHandler handler,SslError error) {
        handler.cancel();
        if(w==web&&TrustedOrigin.includes(locked,error.getUrl()))
          connectScreen("The server’s HTTPS certificate could not be verified. Connection blocked.");
      }
      @Override public void onReceivedError(WebView w,WebResourceRequest req,WebResourceError error) {
        if(req.isForMainFrame()&&w==web)connectScreen("The Team host is unreachable. Reconnect and try again.");
      }
      @Override public void onPageFinished(WebView w,String url) {CookieManager.getInstance().flush();}
    });
    workspace.addView(web,new LinearLayout.LayoutParams(-1,0,1));show(workspace);web.loadUrl(origin.toString()+"/");
  }
  @Override public void onBackPressed() {
    if(web!=null){if(web.canGoBack())web.goBack();else connectScreen("");}
    else super.onBackPressed();
  }
  @Override public void onDestroy() {epoch++;disposeBrowser();super.onDestroy();}
}
