package app.loopnote.mobile;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.util.Rational;
import android.view.View;
import android.view.Gravity;
import android.view.WindowManager;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native sharing, private storage, audio focus and PiP around the bundled UI. */
public class MainActivity extends Activity {
    private static final String ORIGIN = "https://app.loopnote.mobile/";
    private WebView web;
    private boolean ready, wasPip, destroyed;
    private boolean popupConfigured,closingOverlay;
    private long sessionRevision;
    private BroadcastReceiver floatingReceiver;
    private View floatingBar;
    private View floatingRoot;
    private String pendingLink;
    private WebMessagePort bridgePort;
    private final String channelToken=UUID.randomUUID().toString();
    private final ExecutorService storageWorker=Executors.newSingleThreadExecutor();
    protected boolean isSharePopup(){return false;}

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(!isSharePopup()&&(!getSharedPreferences("onboarding",MODE_PRIVATE).getBoolean("complete_v4",false)||!android.provider.Settings.canDrawOverlays(this))){
            startActivity(new Intent(this,SetupActivity.class));finish();return;
        }
        if(isSharePopup()){
            floatingReceiver=new BroadcastReceiver(){@Override public void onReceive(Context context,Intent intent){
                if(intent.getBooleanExtra("shutdown",false)){
                    closingOverlay=true;if(ready)js("window.retireFloatingPanel&&retireFloatingPanel()");else finish();
                }else readFloatingSession();
            }};
            IntentFilter filter=new IntentFilter(FloatingBubbleService.SESSION_CHANGED);
            if(Build.VERSION.SDK_INT>=33)registerReceiver(floatingReceiver,filter,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(floatingReceiver,filter);
        }
        getWindow().setStatusBarColor(Color.rgb(241,248,255));
        getWindow().setNavigationBarColor(Color.rgb(241,248,255));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web=new WebView(this);web.setBackgroundColor(Color.rgb(241,248,255));
        WebView.setWebContentsDebuggingEnabled(false);
        if(isSharePopup()){
            setContentView(createFloatingContent(),new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
            configurePopupWindow();getWindow().getDecorView().post(()->configurePopupWindow());
        }else setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.getSettings().setSupportMultipleWindows(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if(!request.isForMainFrame())return false;
                Uri uri=request.getUrl();
                if("https".equals(uri.getScheme())&&"app.loopnote.mobile".equals(uri.getHost()))return false;
                if(isYouTube(uri))openYouTube(uri.toString());
                return true;
            }
            @Override public void onPageFinished(WebView view,String url){if(bridgePort==null)connectBridge();}
            // Recover from a WebView renderer crash instead of letting it kill the app.
            @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail detail){
                YouTubeRemote.get(MainActivity.this).stopForOwner(channelToken);
                if(!destroyed)recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onConsoleMessage(ConsoleMessage message){
                if(("LOOPNOTE_DOM_READY:"+channelToken).equals(message.message())){if(bridgePort==null)connectBridge();return true;}
                return false;
            }
        });
        try{
            String html=asset("index.html").replace("<head>","<head><script>window.__ANDROID__=true;window.__SHARE_POPUP__=false;window.__FLOATING_PANEL__="+isSharePopup()+";window.__LOOPNOTE_CHANNEL_TOKEN__="+JSONObject.quote(channelToken)+";</script>")
                .replace("<body>",isSharePopup()?"<body class=\"floating-panel\">":"<body>")
                .replace("<link rel=\"stylesheet\" href=\"app.css\">","<style>"+asset("app.css")+"</style>")
                .replace("<script src=\"core.js\"></script>","<script>"+asset("core.js")+"</script>")
                .replace("<script src=\"app.js\"></script>","<script>"+asset("app.js")+"</script>");
            web.loadDataWithBaseURL(ORIGIN,html,"text/html","UTF-8",ORIGIN);
        }catch(Exception error){throw new IllegalStateException("Could not load bundled interface",error);}
        handleIntent(getIntent());
        if(isSharePopup())readFloatingSession();
    }
    private int dp(float value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private View createFloatingContent(){
        FrameLayout container=new FrameLayout(this);floatingRoot=container;
        container.setMinimumWidth(dp(260));container.setMinimumHeight(dp(360));
        GradientDrawable background=new GradientDrawable();background.setColor(Color.rgb(241,248,255));background.setCornerRadius(dp(18));container.setBackground(background);container.setClipToOutline(true);
        LinearLayout bar=new LinearLayout(this);floatingBar=bar;bar.setGravity(Gravity.CENTER_VERTICAL);bar.setPadding(dp(12),0,dp(4),0);bar.setBackgroundColor(Color.rgb(229,242,255));
        TextView title=new TextView(this);title.setText("⠿");title.setTextSize(12);title.setTextColor(Color.rgb(94,113,142));bar.addView(title,new LinearLayout.LayoutParams(0,dp(40),1));title.setGravity(Gravity.CENTER_VERTICAL);
        Button minimize=new Button(this);minimize.setText("—");minimize.setTextColor(Color.rgb(65,85,115));minimize.setTextSize(18);minimize.setContentDescription("아이콘으로 접기");minimize.setBackgroundColor(Color.TRANSPARENT);minimize.setMinWidth(0);minimize.setMinimumWidth(0);minimize.setPadding(0,0,0,0);bar.addView(minimize,new LinearLayout.LayoutParams(dp(42),dp(40)));
        minimize.setOnClickListener(view->{if(ready)js("window.minimizeFloatingPanel&&minimizeFloatingPanel()");else collapsePanel();});
        Button close=new Button(this);close.setText("×");close.setTextColor(Color.rgb(65,85,115));close.setTextSize(23);close.setContentDescription("Loopnote 아이콘과 창 종료");close.setBackgroundColor(Color.TRANSPARENT);close.setMinWidth(0);close.setMinimumWidth(0);close.setPadding(0,0,0,0);bar.addView(close,new LinearLayout.LayoutParams(dp(42),dp(40)));
        close.setOnClickListener(view->{if(ready)js("window.closeFloatingPanel&&closeFloatingPanel()");else shutdownOverlay();});
        View.OnTouchListener drag=new View.OnTouchListener(){float downX,downY;int x,y;@Override public boolean onTouch(View view,MotionEvent event){WindowManager.LayoutParams p=getWindow().getAttributes();switch(event.getActionMasked()){
            case MotionEvent.ACTION_DOWN:downX=event.getRawX();downY=event.getRawY();x=p.x;y=p.y;return true;
            case MotionEvent.ACTION_MOVE:int sw=getResources().getDisplayMetrics().widthPixels,sh=getResources().getDisplayMetrics().heightPixels;p.x=Math.max(0,Math.min(sw-p.width,x+Math.round(event.getRawX()-downX)));p.y=Math.max(0,Math.min(Math.max(0,sh-p.height),y+Math.round(event.getRawY()-downY)));getWindow().setAttributes(p);return true;
            case MotionEvent.ACTION_UP:case MotionEvent.ACTION_CANCEL:return true;}return false;}};
        title.setOnTouchListener(drag);bar.setOnTouchListener(drag);
        // A zero-height weighted WebView collapses inside dialog/wrap-content measurement.
        // Give the body real bounds and lay it out below the header instead.
        web.setMinimumHeight(dp(280));
        FrameLayout.LayoutParams body=new FrameLayout.LayoutParams(-1,-1);body.topMargin=dp(40);
        container.addView(web,body);container.addView(bar,new FrameLayout.LayoutParams(-1,dp(40)));return container;
    }
    private void configurePopupWindow(){
        boolean firstLayout=!popupConfigured;popupConfigured=true;
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        getWindow().setDimAmount(0f);
        getWindow().setGravity(Gravity.TOP|Gravity.LEFT);
        float density=getResources().getDisplayMetrics().density;
        android.util.DisplayMetrics metrics=new android.util.DisplayMetrics();getWindowManager().getDefaultDisplay().getMetrics(metrics);
        int sw=metrics.widthPixels,sh=metrics.heightPixels;
        int width=Math.min((int)(sw*.86f),(int)(520*density));
        int height=(int)(sh*.64f);
        if(floatingRoot!=null){floatingRoot.setMinimumHeight(height);floatingRoot.setMinimumWidth(width);}
        getWindow().setLayout(width,height);
        WindowManager.LayoutParams p=getWindow().getAttributes();if(firstLayout){p.x=(sw-width)/2;p.y=(sh-height)/2;}getWindow().setAttributes(p);
    }
    private void bubbleCommand(String action){if(FloatingBubbleService.isRunning)try{startService(new Intent(this,FloatingBubbleService.class).setAction(action));}catch(Exception ignored){}}
    private void collapsePanel(){bubbleCommand(FloatingBubbleService.ACTION_SHOW);moveTaskToBack(true);}
    private void shutdownOverlay(){YouTubeRemote.get(this).stop();closingOverlay=true;stopService(new Intent(this,FloatingBubbleService.class));finish();}
    private void readFloatingSession(){android.content.SharedPreferences session=getSharedPreferences("floating_session",MODE_PRIVATE);long revision=session.getLong("revision",0);if(revision!=sessionRevision){sessionRevision=revision;pendingLink=session.getString("link",null);if(ready)deliverPending();}}
    private void connectBridge(){
        WebMessagePort[] ports=web.createWebMessageChannel();bridgePort=ports[0];
        bridgePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
            @Override public void onMessage(WebMessagePort port,WebMessage message){
                long requestId=-1;try{JSONObject data=new JSONObject(message.getData());String action=data.optString("action");long id=data.getLong("id");requestId=id;
                    if("load".equals(action)||"saveVideo".equals(action)){
                        storageWorker.execute(()->{try{if("load".equals(action))reply(id,LibraryStore.load(MainActivity.this),null);else reply(id,LibraryStore.saveVideo(MainActivity.this,data.getString("videoId"),data.isNull("value")?null:data.getString("value"),data.getLong("expectedRev")),null);}catch(Exception error){ErrorLog.add(MainActivity.this,action,error.getMessage());reply(id,null,error.getMessage());}});return;
                    }
                    Object result=true;
                    switch(action){
                        case "ready":ready=true;web.post(()->deliverPending());break;
                        case "minimize":result=enterMini();break;
                        case "closeMini":if(isInPictureInPictureMode())web.post(()->finish());break;
                        case "closePopup":if(isSharePopup())web.post(()->finish());break;
                        case "collapsePanel":if(isSharePopup())web.post(()->collapsePanel());break;
                        case "closeOverlay":if(isSharePopup())web.post(()->shutdownOverlay());break;
                        case "retirePanel":if(isSharePopup())web.post(()->finish());break;
                        case "showBubble":web.post(()->startActivity(new Intent(MainActivity.this,ShareEntryActivity.class)));break;
                        case "openSetup":web.post(()->startActivity(new Intent(MainActivity.this,SetupActivity.class)));break;
                        case "openNotificationAccess":web.post(()->SetupActivity.openNotificationAccess(MainActivity.this));break;
                        case "openAppDetails":web.post(()->SetupActivity.openAppDetails(MainActivity.this));break;
                        case "logError":ErrorLog.add(MainActivity.this,"화면",data.optString("message"));break;
                        case "appInfo":result=new JSONObject().put("version",ErrorLog.versionName(MainActivity.this)).put("errors",ErrorLog.count(MainActivity.this)).put("backup",!isSharePopup()).put("access",YouTubeRemote.hasAccess(MainActivity.this));break;
                        case "copyErrorLog":FloatingPanel.copyErrorLog(MainActivity.this);break;
                        case "exportBackup":if(isSharePopup())throw new Exception("앱을 직접 열어 백업해 주세요.");String json=data.getString("json"),name=data.getString("name");web.post(()->startExport(json,name));break;
                        case "importBackup":if(isSharePopup())throw new Exception("앱을 직접 열어 가져와 주세요.");web.post(()->startImport());break;
                        case "mediaSnapshot":result=YouTubeRemote.get(MainActivity.this).snapshot(data.getString("videoId"),isSharedVideo(data.getString("videoId")));break;
                        case "mediaStart":
                            if(!android.provider.Settings.canDrawOverlays(MainActivity.this))throw new Exception("다른 앱 위에 표시를 먼저 허용해 주세요.");
                            result=YouTubeRemote.get(MainActivity.this).start(channelToken,data.getString("videoId"),isSharedVideo(data.getString("videoId")),data.getLong("startMs"),data.getLong("endMs"),data.getInt("count"));
                            if(!FloatingBubbleService.isRunning)startForegroundService(new Intent(MainActivity.this,FloatingBubbleService.class).setAction(FloatingBubbleService.ACTION_HIDE));break;
                        case "mediaStop":result=YouTubeRemote.get(MainActivity.this).stopForOwner(channelToken);break;
                        case "playing":case "stopped":break;
                        case "openYoutube":openYouTube(data.optString("url"));break;
                        default:throw new IllegalArgumentException("알 수 없는 앱 요청이에요.");
                    }
                    reply(id,result,null);
                }catch(Exception problem){ErrorLog.add(MainActivity.this,FloatingPanel.actionOf(message),problem.getMessage());if(requestId>=0)reply(requestId,null,problem.getMessage());}
            }
        });
        // Send the capability only to the bundled top-level document, never to YouTube frames.
        web.postWebMessage(new WebMessage(channelToken,new WebMessagePort[]{ports[1]}),Uri.parse(ORIGIN));
    }
    // ---- Backup: system file picker, so no storage permission is needed. ----
    private static final int REQUEST_EXPORT = 41, REQUEST_IMPORT = 42;
    private static final int MAX_BACKUP_BYTES = 5_000_000;
    private String pendingExport;

    private void startExport(String json, String name) {
        pendingExport = json;
        try {
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, name), REQUEST_EXPORT);
        } catch (Exception error) {
            pendingExport = null;
            backupDone("onBackupExported", false, "파일 저장 창을 열지 못했어요.");
        }
    }

    private void startImport() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"}),
                REQUEST_IMPORT);
        } catch (Exception error) {
            backupDone("onBackupImported", false, "파일 선택 창을 열지 못했어요.");
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (request != REQUEST_EXPORT && request != REQUEST_IMPORT) return;
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (request == REQUEST_EXPORT) {
            String json = pendingExport;
            pendingExport = null;
            if (uri == null || json == null) { backupDone("onBackupExported", false, null); return; }
            storageWorker.execute(() -> {
                try (java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException("no stream");
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                    backupDone("onBackupExported", true, null);
                } catch (Exception error) {
                    ErrorLog.add(this, "백업 내보내기", error.getMessage());
                    backupDone("onBackupExported", false, "백업 파일을 저장하지 못했어요.");
                }
            });
        } else {
            if (uri == null) { backupDone("onBackupImported", false, null); return; }
            storageWorker.execute(() -> {
                try (InputStream in = getContentResolver().openInputStream(uri);
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (in == null) throw new IOException("no stream");
                    byte[] buffer = new byte[8192];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                        if (out.size() > MAX_BACKUP_BYTES) throw new IOException("백업 파일이 너무 커요.");
                    }
                    backupDone("onBackupImported", true, out.toString(StandardCharsets.UTF_8.name()));
                } catch (Exception error) {
                    ErrorLog.add(this, "백업 가져오기", error.getMessage());
                    backupDone("onBackupImported", false, "백업 파일을 읽지 못했어요.");
                }
            });
        }
    }

    /** Calls window[callback](ok, value) in the page; value is a message or the file text. */
    private void backupDone(String callback, boolean ok, String value) {
        runOnUiThread(() -> js("window." + callback + "&&" + callback + "(" + ok + ","
            + (value == null ? "null" : JSONObject.quote(value)) + ")"));
    }

    private void reply(long id,Object value,String error){
        runOnUiThread(()->{if(destroyed||bridgePort==null)return;try{JSONObject response=new JSONObject();response.put("id",id);response.put("result",value==null?JSONObject.NULL:value);if(error!=null)response.put("error",error);bridgePort.postMessage(new WebMessage(response.toString()));}catch(Exception ignored){}});
    }
    private String asset(String name)throws Exception{try(InputStream input=getAssets().open(name);ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[8192];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);return output.toString(StandardCharsets.UTF_8.name());}}
    private void js(String code){if(!destroyed&&web!=null)web.evaluateJavascript(code,null);}
    private boolean isYouTube(Uri uri){String host=uri.getHost();return "https".equals(uri.getScheme())&&("www.youtube.com".equals(host)||"youtube.com".equals(host)||"m.youtube.com".equals(host)||"music.youtube.com".equals(host)||"youtu.be".equals(host));}
    private void openYouTube(String value){Uri uri=Uri.parse(value);if(!isYouTube(uri))return;try{startActivity(new Intent(Intent.ACTION_VIEW,uri).setPackage("com.google.android.youtube"));}catch(Exception ignored){android.widget.Toast.makeText(this,"유튜브 앱을 열 수 없어요.",android.widget.Toast.LENGTH_SHORT).show();}}
    private void handleIntent(Intent intent){if(intent==null)return;if(Intent.ACTION_SEND.equals(intent.getAction()))pendingLink=intent.getStringExtra(Intent.EXTRA_TEXT);if(ready)deliverPending();}
    private void deliverPending(){if(!ready||pendingLink==null)return;String value=pendingLink;pendingLink=null;String method=isSharePopup()?"receiveFloatingYouTubeLink":"receiveYouTubeLink";js("window."+method+"&&"+method+"("+JSONObject.quote(value)+")");}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);handleIntent(intent);if(isSharePopup())readFloatingSession();}
    private boolean enterMini(){
        if(!getPackageManager().hasSystemFeature("android.software.picture_in_picture"))return false;
        try{
            js("window.onNativePip&&onNativePip(true)");
            boolean entered=enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new Rational(16,10)).build());
            if(!entered)js("window.onNativePip&&onNativePip(false)");return entered;
        }catch(Exception ignored){js("window.onNativePip&&onNativePip(false)");return false;}
    }
    @Override public void onPictureInPictureModeChanged(boolean pip,Configuration config){super.onPictureInPictureModeChanged(pip,config);wasPip=pip||wasPip;if(floatingBar!=null)floatingBar.setVisibility(pip?View.GONE:View.VISIBLE);js("window.onNativePip&&onNativePip("+pip+")");if(isSharePopup())bubbleCommand(pip?FloatingBubbleService.ACTION_SHOW:FloatingBubbleService.ACTION_HIDE);}
    @Override protected void onStop(){super.onStop();if(isSharePopup()&&!closingOverlay)bubbleCommand(FloatingBubbleService.ACTION_SHOW);}
    @Override protected void onPause(){super.onPause();if(!isInPictureInPictureMode())js("window.setPanelVisible&&setPanelVisible(false)");}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();js("window.setPanelVisible&&setPanelVisible(true)");if(!isInPictureInPictureMode()){wasPip=false;if(isSharePopup()){configurePopupWindow();readFloatingSession();bubbleCommand(FloatingBubbleService.ACTION_HIDE);}else if(ready)js("window.onNativeResume&&onNativeResume()");}}
    @Override protected void onPostResume(){super.onPostResume();if(isSharePopup()&&web!=null)getWindow().getDecorView().post(()->configurePopupWindow());}
    @Override public void onConfigurationChanged(Configuration config){super.onConfigurationChanged(config);if(isSharePopup()&&!isInPictureInPictureMode()){popupConfigured=false;configurePopupWindow();}}
    private boolean isSharedVideo(String id){String link=getSharedPreferences("floating_session",MODE_PRIVATE).getString("link","");return isSharePopup()&&id.equals(FloatingBubbleService.sharedVideoId(link));}
    @Override public void onBackPressed(){if(web==null){super.onBackPressed();return;}web.evaluateJavascript("window.onNativeBack&&onNativeBack()",result->{if(!"true".equals(result)){if(isSharePopup())collapsePanel();else finish();}});}
    @Override protected void onDestroy(){destroyed=true;if(floatingReceiver!=null)unregisterReceiver(floatingReceiver);storageWorker.shutdown();if(bridgePort!=null){bridgePort.close();bridgePort=null;}if(web!=null){web.stopLoading();web.destroy();web=null;}super.onDestroy();}
}

