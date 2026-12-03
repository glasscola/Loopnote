package app.loopnote.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.Toast;

/** Owns both the draggable icon and the real overlay settings panel. */
public final class FloatingBubbleService extends Service {
    public static volatile boolean isRunning;
    public static final String ACTION_SHARE="app.loopnote.mobile.SHARE_TO_BUBBLE";
    public static final String ACTION_SHOW="app.loopnote.mobile.SHOW_BUBBLE";
    public static final String ACTION_HIDE="app.loopnote.mobile.HIDE_BUBBLE";
    public static final String ACTION_STOP="app.loopnote.mobile.STOP_BUBBLE";
    public static final String ACTION_OPEN="app.loopnote.mobile.OPEN_PANEL";
    public static final String SESSION_CHANGED="app.loopnote.mobile.FLOATING_SESSION_CHANGED";
    private static final int NOTICE=31;
    private WindowManager windows;
    private View bubble;
    private WindowManager.LayoutParams position;
    private boolean added;
    private FloatingPanel panel;
    private final Handler handler=new Handler();
    private int screenWidth,screenHeight;

    @Override public void onCreate(){
        super.onCreate();isRunning=true;windows=(WindowManager)getSystemService(WINDOW_SERVICE);updateBounds();
        NotificationManager notices=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        notices.createNotificationChannel(new NotificationChannel("floating_controls","떠 있는 Loopnote 아이콘",NotificationManager.IMPORTANCE_LOW));
        Intent open=new Intent(this,FloatingBubbleService.class).setAction(ACTION_OPEN);
        PendingIntent openAction=PendingIntent.getService(this,31,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stopAction=PendingIntent.getService(this,32,new Intent(this,FloatingBubbleService.class).setAction(ACTION_STOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification notice=new Notification.Builder(this,"floating_controls").setSmallIcon(R.drawable.ic_loopnote).setContentTitle("Loopnote 아이콘 표시 중")
            .setContentText("아이콘을 눌러 앱 창을 열거나 길게 눌러 종료하세요.").setContentIntent(openAction).setOngoing(true)
            .addAction(new Notification.Action.Builder(null,"종료",stopAction).build()).build();
        if(Build.VERSION.SDK_INT>=34)startForeground(NOTICE,notice,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);else startForeground(NOTICE,notice);
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        String action=intent==null?ACTION_STOP:intent.getAction();
        if(ACTION_STOP.equals(action)){stopSession();return START_NOT_STICKY;}
        if(!Settings.canDrawOverlays(this)){stopSelf();return START_NOT_STICKY;}
        YouTubeRemote.get(this).prepare();
        if(ACTION_SHARE.equals(action)){
            String value=intent.getStringExtra(Intent.EXTRA_TEXT);
            if(value!=null){YouTubeRemote.get(this).beginShare(sharedVideoId(value));getSharedPreferences("floating_session",MODE_PRIVATE).edit().putString("link",value).putLong("revision",System.currentTimeMillis()).apply();
                sendBroadcast(new Intent(SESSION_CHANGED).setPackage(getPackageName()));}
        }
        if(ACTION_SHARE.equals(action)||ACTION_OPEN.equals(action))openPanel();
        else if(ACTION_HIDE.equals(action))hide();else{if(panel!=null)panel.hide();show();}
        return START_NOT_STICKY;
    }
    static String sharedVideoId(String text) {
        java.util.regex.Matcher link = java.util.regex.Pattern
            .compile("https?://[^\\s<>]+", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(text.trim());
        if (!link.find()) return text.trim().matches("[A-Za-z0-9_-]{11}") ? text.trim() : "";
        android.net.Uri uri = android.net.Uri.parse(link.group());
        String host = uri.getHost();
        if (host == null) return "";
        host = host.toLowerCase(java.util.Locale.ROOT);
        java.util.List<String> path = uri.getPathSegments();
        String id = null;
        if ("youtu.be".equals(host) && !path.isEmpty()) {
            id = path.get(0);
        } else if ("youtube.com".equals(host) || "www.youtube.com".equals(host)
                || "m.youtube.com".equals(host) || "music.youtube.com".equals(host)) {
            id = uri.getQueryParameter("v");
            if ((id == null || id.isEmpty()) && path.size() >= 2
                    && java.util.Arrays.asList("shorts", "embed", "live").contains(path.get(0))) {
                id = path.get(1);
            }
        }
        return id != null && id.matches("[A-Za-z0-9_-]{11}") ? id : "";
    }
    private int dp(float value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private void updateBounds(){DisplayMetrics metrics=new DisplayMetrics();windows.getDefaultDisplay().getMetrics(metrics);screenWidth=metrics.widthPixels;screenHeight=metrics.heightPixels;}
    private void createBubble(){
        ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.ic_loopnote);icon.setPadding(dp(6),dp(6),dp(6),dp(6));
        GradientDrawable background=new GradientDrawable();background.setColor(Color.rgb(245,247,251));background.setShape(GradientDrawable.OVAL);background.setStroke(dp(1),Color.rgb(113,155,245));
        icon.setBackground(background);icon.setElevation(dp(8));icon.setContentDescription("Loopnote 열기. 드래그로 이동, 길게 눌러 종료");
        icon.setOnClickListener(view->openPanel());
        bubble=icon;
        position=new WindowManager.LayoutParams(dp(58),dp(58),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
        position.gravity=Gravity.TOP|Gravity.LEFT;
        android.content.SharedPreferences preferences=getSharedPreferences("floating_position",MODE_PRIVATE);
        position.x=preferences.getBoolean("left",false)?dp(8):screenWidth-dp(66);
        position.y=(int)(preferences.getFloat("fractionY",.43f)*screenHeight);clamp();
        icon.setOnTouchListener(new View.OnTouchListener(){
            float downX,downY;int startX,startY;boolean dragged,longPressed;
            final Runnable longPress=()->{longPressed=true;stopSession();};
            @Override public boolean onTouch(View view,MotionEvent event){
                switch(event.getActionMasked()){
                    case MotionEvent.ACTION_DOWN:downX=event.getRawX();downY=event.getRawY();startX=position.x;startY=position.y;dragged=false;longPressed=false;handler.postDelayed(longPress,700);return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx=event.getRawX()-downX,dy=event.getRawY()-downY;
                        if(Math.abs(dx)+Math.abs(dy)>ViewConfiguration.get(view.getContext()).getScaledTouchSlop()){dragged=true;handler.removeCallbacks(longPress);}
                        if(dragged){position.x=startX+Math.round(dx);position.y=startY+Math.round(dy);clamp();updatePosition();}return true;
                    case MotionEvent.ACTION_UP:
                        handler.removeCallbacks(longPress);if(longPressed)return true;
                        if(dragged){boolean left=position.x+position.width/2<screenWidth/2;position.x=left?dp(8):screenWidth-dp(66);clamp();updatePosition();getSharedPreferences("floating_position",MODE_PRIVATE).edit().putBoolean("left",left).putFloat("fractionY",(float)position.y/screenHeight).apply();}
                        else view.performClick();return true;
                    case MotionEvent.ACTION_CANCEL:handler.removeCallbacks(longPress);return true;
                }return false;
            }
        });
    }
    private void clamp(){position.x=Math.max(0,Math.min(screenWidth-position.width,position.x));position.y=Math.max(dp(24),Math.min(screenHeight-position.height-dp(32),position.y));}
    private void updatePosition(){if(added)try{windows.updateViewLayout(bubble,position);}catch(Exception ignored){stopSelf();}}
    private void show(){if(bubble==null)createBubble();if(!added)try{windows.addView(bubble,position);added=true;}catch(Exception error){Toast.makeText(this,"화면 위에 아이콘을 표시하지 못했어요. 표시 권한을 확인해 주세요.",Toast.LENGTH_LONG).show();stopSelf();}}
    private void hide(){if(added){try{windows.removeView(bubble);}catch(Exception ignored){}added=false;}}
    private void openPanel(){
        try{
            if(panel!=null&&panel.isDestroyed())panel=null;
            if(panel==null)panel=new FloatingPanel(this,
                ()->{if(panel!=null)panel.hide();show();},
                ()->stopSession(),
                ()->{panel=null;show();Toast.makeText(this,"Loopnote 창을 다시 열어 주세요.",Toast.LENGTH_SHORT).show();});
            hide();panel.show();
        }
        catch(Exception error){
            if(panel!=null){panel.destroy();panel=null;}
            show();
            Toast.makeText(this,"앱 창을 열지 못했어요. 아이콘을 다시 눌러 주세요.",Toast.LENGTH_LONG).show();
        }
    }
    @Override public void onConfigurationChanged(Configuration configuration){super.onConfigurationChanged(configuration);updateBounds();if(position!=null){clamp();updatePosition();}if(panel!=null)panel.resize(false);}
    private void stopSession(){sendBroadcast(new Intent(SESSION_CHANGED).setPackage(getPackageName()).putExtra("shutdown",true));stopSelf();}
    @Override public void onDestroy(){YouTubeRemote.get(this).disconnect();isRunning=false;handler.removeCallbacksAndMessages(null);if(panel!=null){panel.destroy();panel=null;}hide();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
}
