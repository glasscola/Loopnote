package app.loopnote.mobile;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A real application overlay: opening it never pauses the YouTube Activity. */
final class FloatingPanel {
    private static final String ORIGIN="https://app.loopnote.mobile/";
    private final Context app,ui;
    private final WindowManager windows;
    private final Runnable collapse,close,lost;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService storage=Executors.newSingleThreadExecutor();
    private final String token=UUID.randomUUID().toString();
    private final FrameLayout root;
    private final WebView web;
    private final WindowManager.LayoutParams position;
    private WebMessagePort bridge;
    private boolean visible,ready,destroyed,expanded;
    private Button expand;
    private long revision;
    private String pending;

    /** @param lost called after the panel destroyed itself (e.g. its WebView renderer died). */
    FloatingPanel(Context context,Runnable collapse,Runnable close,Runnable lost){
        app=context.getApplicationContext();this.collapse=collapse;this.close=close;this.lost=lost;YouTubeRemote.get(app).prepare();
        WindowManager base=(WindowManager)context.getSystemService(Context.WINDOW_SERVICE);
        Context display=context.createDisplayContext(base.getDefaultDisplay());
        if(Build.VERSION.SDK_INT>=30)display=display.createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,null);
        ui=new ContextThemeWrapper(display,android.R.style.Theme_Material_Light_NoActionBar);
        windows=(WindowManager)ui.getSystemService(Context.WINDOW_SERVICE);
        root=new FrameLayout(ui);GradientDrawable bg=new GradientDrawable();bg.setColor(Color.rgb(241,248,255));bg.setCornerRadius(dp(20));root.setBackground(bg);root.setClipToOutline(true);root.setElevation(dp(12));
        web=new WebView(ui);web.setBackgroundColor(Color.rgb(241,248,255));web.setMinimumHeight(0);WebView.setWebContentsDebuggingEnabled(false);
        FrameLayout.LayoutParams body=new FrameLayout.LayoutParams(-1,-1);body.topMargin=dp(40);root.addView(web,body);
        LinearLayout bar=new LinearLayout(ui);bar.setGravity(Gravity.CENTER_VERTICAL);bar.setBackgroundColor(Color.rgb(229,242,255));bar.setPadding(dp(12),0,dp(4),0);
        TextView grip=new TextView(ui);grip.setText("이동");grip.setContentDescription("누른 채로 끌어 창 이동");grip.setTextColor(Color.rgb(75,111,159));grip.setGravity(Gravity.CENTER_VERTICAL);bar.addView(grip,new LinearLayout.LayoutParams(0,dp(40),1));
        expand=headerButton("구간 목록","구간 목록 열기",13);expand.setTypeface(null,android.graphics.Typeface.BOLD);bar.addView(expand,new LinearLayout.LayoutParams(dp(96),dp(40)));expand.setOnClickListener(v->{if(ready)js("window.onHeaderExpand&&onHeaderExpand()");else setExpanded(!expanded);});
        Button min=headerButton("—","아이콘으로 접기",18);bar.addView(min,new LinearLayout.LayoutParams(dp(42),dp(40)));min.setOnClickListener(v->js("minimizeFloatingPanel()"));
        Button x=headerButton("×","Loopnote 아이콘과 창 종료",23);bar.addView(x,new LinearLayout.LayoutParams(dp(42),dp(40)));x.setOnClickListener(v->js("closeFloatingPanel()"));
        root.addView(bar,new FrameLayout.LayoutParams(-1,dp(40)));
        position=new WindowManager.LayoutParams(1,1,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
        position.gravity=Gravity.TOP|Gravity.LEFT;position.softInputMode=WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;position.setTitle("Loopnote 시간 설정");resize(true);
        View.OnTouchListener drag=new View.OnTouchListener(){float dx,dy;int x,y;public boolean onTouch(View v,MotionEvent e){switch(e.getActionMasked()){case MotionEvent.ACTION_DOWN:dx=e.getRawX();dy=e.getRawY();x=position.x;y=position.y;return true;case MotionEvent.ACTION_MOVE:position.x=x+Math.round(e.getRawX()-dx);position.y=y+Math.round(e.getRawY()-dy);clamp();relayout();return true;case MotionEvent.ACTION_UP:case MotionEvent.ACTION_CANCEL:return true;}return false;}};
        grip.setOnTouchListener(drag);bar.setOnTouchListener(drag);
        web.setOnKeyListener((v,key,e)->{if(key==KeyEvent.KEYCODE_BACK){if(e.getAction()==KeyEvent.ACTION_UP)js("onFloatingBack()");return true;}return false;});
        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);web.getSettings().setSupportMultipleWindows(false);
        web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(!r.isForMainFrame())return false;return !ORIGIN.equals(r.getUrl().toString());}@Override public void onPageFinished(WebView v,String url){if(bridge==null)connect();}
            // Without this, a renderer crash (common under memory pressure) kills the whole app.
            @Override public boolean onRenderProcessGone(WebView v,android.webkit.RenderProcessGoneDetail detail){main.post(()->{destroy();lost.run();});return true;}});
        web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){if(("LOOPNOTE_DOM_READY:"+token).equals(m.message())){if(bridge==null)connect();return true;}return false;}});
        try{String html=asset("index.html").replace("<head>","<head><script>window.__ANDROID__=true;window.__SHARE_POPUP__=false;window.__FLOATING_PANEL__=true;window.__LOOPNOTE_CHANNEL_TOKEN__="+JSONObject.quote(token)+";</script>").replace("<body>","<body class=\"floating-panel\">").replace("<link rel=\"stylesheet\" href=\"app.css\">","<style>"+asset("app.css")+"</style>").replace("<script src=\"core.js\"></script>","<script>"+asset("core.js")+"</script>").replace("<script src=\"app.js\"></script>","<script>"+asset("app.js")+"</script>");web.loadDataWithBaseURL(ORIGIN,html,"text/html","UTF-8",ORIGIN);}catch(Exception e){destroy();throw new IllegalStateException(e);}
    }
    private int dp(float n){return Math.round(n*ui.getResources().getDisplayMetrics().density);}
    private Button headerButton(String label,String description,int size){Button b=new Button(ui);b.setText(label);b.setContentDescription(description);b.setTextSize(size);b.setTextColor(Color.rgb(28,71,130));b.setBackgroundColor(Color.TRANSPARENT);b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(0,0,0,0);return b;}
    void resize(boolean center){android.util.DisplayMetrics m=new android.util.DisplayMetrics();windows.getDefaultDisplay().getMetrics(m);position.width=Math.min((int)(m.widthPixels*.92f),dp(520));position.height=expanded?Math.min((int)(m.heightPixels*.70f),dp(650)):dp(184);if(center){position.x=(m.widthPixels-position.width)/2;position.y=m.heightPixels-position.height-dp(32);}clamp();relayout();}
    private void relayout(){if(!visible)return;try{windows.updateViewLayout(root,position);}catch(RuntimeException detached){visible=false;}}
    private void setExpanded(boolean value){expanded=value;expand.setText(value?"작게 보기":"구간 목록");expand.setContentDescription(value?"창 작게 보기":"구간 목록 열기");resize(true);js("setPanelExpanded("+value+")");}
    private void clamp(){android.util.DisplayMetrics m=new android.util.DisplayMetrics();windows.getDefaultDisplay().getMetrics(m);position.x=Math.max(0,Math.min(m.widthPixels-position.width,position.x));position.y=Math.max(dp(24),Math.min(m.heightPixels-position.height-dp(24),position.y));}
    void show(){if(destroyed)return;updateSession();if(!visible){windows.addView(root,position);visible=true;web.onResume();js("window.setPanelVisible&&setPanelVisible(true)");}}
    void hide(){if(visible){visible=false;js("window.setPanelVisible&&setPanelVisible(false)");try{windows.removeView(root);}catch(RuntimeException alreadyRemoved){}}}
    void updateSession(){android.content.SharedPreferences p=app.getSharedPreferences("floating_session",0);long next=p.getLong("revision",0);if(next!=revision){revision=next;pending=p.getString("link",null);deliver();}}
    private void deliver(){if(ready&&pending!=null){String value=pending;pending=null;js("receiveFloatingYouTubeLink("+JSONObject.quote(value)+")");}}
    private boolean shared(String id) {
        String link = app.getSharedPreferences("floating_session", 0).getString("link", "");
        return id.equals(FloatingBubbleService.sharedVideoId(link));
    }
    private void connect(){WebMessagePort[] ports=web.createWebMessageChannel();bridge=ports[0];bridge.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){@Override public void onMessage(WebMessagePort port,WebMessage message){long id=-1;try{JSONObject d=new JSONObject(message.getData());id=d.getLong("id");final long request=id;String action=d.getString("action");if("load".equals(action)||"saveVideo".equals(action)){storage.execute(()->{try{if("load".equals(action))reply(request,LibraryStore.load(app),null);else reply(request,LibraryStore.saveVideo(app,d.getString("videoId"),d.isNull("value")?null:d.getString("value"),d.getLong("expectedRev")),null);}catch(Exception e){failed(action,request,e);}});return;}
            Object result=true;switch(action){
                case "ready":ready=true;main.post(()->deliver());break;
                case "mediaSnapshot":result=YouTubeRemote.get(app).snapshot(d.getString("videoId"),shared(d.getString("videoId")));break;
                case "mediaStart":result=YouTubeRemote.get(app).start(token,d.getString("videoId"),shared(d.getString("videoId")),d.getLong("startMs"),d.getLong("endMs"),d.getInt("count"));break;
                case "mediaStartSequence": {
                    String videoId = d.getString("videoId");
                    result = YouTubeRemote.get(app).startSequence(token, videoId, shared(videoId), d.getJSONArray("ranges"), d.getInt("count"));
                    break;
                }
                case "mediaRestartSequence": {
                    String videoId = d.getString("videoId");
                    result = YouTubeRemote.get(app).restartSequence(token, videoId, shared(videoId),
                        d.getJSONArray("ranges"), d.getInt("editedIndex"));
                    break;
                }
                case "panelExpanded":setExpanded(d.optBoolean("expanded",false));break;
                case "mediaStop":result=YouTubeRemote.get(app).stopForOwner(token);break;
                case "collapsePanel":case "minimize":case "closePopup":main.post(collapse);break;
                case "closeOverlay":case "retirePanel":main.post(close);break;
                case "openSetup":external(new Intent(app,SetupActivity.class));break;
                case "openNotificationAccess":main.post(()->{collapse.run();SetupActivity.openNotificationAccess(app);});break;
                case "openAppDetails":main.post(()->{collapse.run();SetupActivity.openAppDetails(app);});break;
                case "logError":ErrorLog.add(app,"화면",d.optString("message"));break;
                case "appInfo":result=new JSONObject().put("version",ErrorLog.versionName(app)).put("errors",ErrorLog.count(app)).put("access",YouTubeRemote.hasAccess(app));break;
                case "copyErrorLog":copyErrorLog(app);break;
                case "openYoutube":Uri uri=Uri.parse(d.optString("url"));String host=uri.getHost();if(!"https".equals(uri.getScheme())||!("www.youtube.com".equals(host)||"youtube.com".equals(host)||"youtu.be".equals(host)))throw new Exception("YouTube 링크를 확인해 주세요.");external(new Intent(Intent.ACTION_VIEW,uri).setPackage("com.google.android.youtube"));break;
                case "playing":case "stopped":case "closeMini":break;
                default:throw new Exception("알 수 없는 앱 요청이에요.");
            }reply(id,result,null);
        }catch(Exception e){failed(actionOf(message),id,e);}}});web.postWebMessage(new WebMessage(token,new WebMessagePort[]{ports[1]}),Uri.parse(ORIGIN));}
    private void failed(String action,long id,Exception e){ErrorLog.add(app,action,e.getMessage());if(id>=0)reply(id,null,e.getMessage());}
    static String actionOf(WebMessage message){try{return new JSONObject(message.getData()).optString("action","요청");}catch(Exception e){return "요청";}}
    static void copyErrorLog(Context context){android.content.ClipboardManager clip=(android.content.ClipboardManager)context.getSystemService(Context.CLIPBOARD_SERVICE);clip.setPrimaryClip(android.content.ClipData.newPlainText("Loopnote 오류 기록",ErrorLog.text(context)));}
    private void external(Intent i){main.post(()->{collapse.run();try{app.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(Exception missing){ErrorLog.add(app,"화면 열기",missing.getMessage());android.widget.Toast.makeText(app,"화면을 열지 못했어요.",android.widget.Toast.LENGTH_SHORT).show();}});}
    private void reply(long id,Object result,String error){main.post(()->{if(destroyed||bridge==null)return;try{JSONObject v=new JSONObject().put("id",id).put("result",result==null?JSONObject.NULL:result);if(error!=null)v.put("error",error);bridge.postMessage(new WebMessage(v.toString()));}catch(Exception ignored){}});}
    private String asset(String name)throws Exception{try(InputStream in=app.getAssets().open(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return out.toString(StandardCharsets.UTF_8.name());}}
    private void js(String code){if(!destroyed)web.evaluateJavascript(code,null);}
    boolean isDestroyed(){return destroyed;}
    void destroy(){if(destroyed)return;hide();destroyed=true;YouTubeRemote.get(app).stopForOwner(token);storage.shutdown();if(bridge!=null)bridge.close();web.stopLoading();web.destroy();}
}
