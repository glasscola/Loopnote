package app.loopnote.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Real Android permission links plus a private-storage write/read check. */
public final class SetupActivity extends Activity {
    private final int background=Color.rgb(241,248,255),mint=Color.rgb(23,87,220),white=Color.rgb(24,36,59),muted=Color.rgb(107,123,147);
    private TextView overlayStatus,storageStatus,accessStatus;
    private Button start,retry;
    private boolean storageOk,checking;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(background);scroll.setFillViewport(true);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(24),dp(28),dp(24),dp(28));scroll.addView(root);setContentView(scroll);
        root.addView(text(getString(R.string.app_name),14,mint,true));
        TextView title=text("사용 설정",28,white,true);add(root,title,14,10);
        add(root,text("표시 권한 · 저장 · 재생 감지",14,muted,false),0,20);
        LinearLayout overlay=card();root.addView(overlay);
        overlay.addView(text("01  다른 앱 위에 표시",18,white,true));
        add(overlay,text("유튜브 위에 아이콘을 표시해요. 아이콘을 누르면 작은 창이 열려요.",13,muted,false),9,12);
        overlayStatus=text("상태 확인 중…",13,mint,true);overlay.addView(overlayStatus);
        Button permission=button("설정하러 가기",false);add(overlay,permission,10,0);permission.setOnClickListener(view->openOverlaySettings());
        LinearLayout storage=card();add(root,storage,16,0);
        storage.addView(text("02  반복 구간 저장",18,white,true));
        add(storage,text("앱 내부에 저장해요. 사진·동영상 접근 권한은 필요하지 않아요. 실제로 쓰고 다시 읽어 저장 기능을 검사합니다.",13,muted,false),9,12);
        storageStatus=text("저장 기능 점검 중…",13,mint,true);storage.addView(storageStatus);
        retry=button("저장 기능 다시 확인",false);add(storage,retry,10,0);retry.setOnClickListener(view->checkStorage());
        Button details=button("앱 저장공간 설정 열기",false);add(storage,details,6,0);details.setOnClickListener(view->openAppSettings());
        LinearLayout access=card();add(root,access,16,0);
        access.addView(text("03  알림 접근",18,white,true));
        add(access,text("재생 중인 유튜브를 찾아 구간으로 이동시키는 데 필요해요. 알림 내용은 읽거나 저장하지 않아요. 설정 목록에서 ‘유튜브구간반복’을 켜 주세요.",13,muted,false),9,12);
        accessStatus=text("상태 확인 중…",13,mint,true);access.addView(accessStatus);
        Button accessButton=button("알림 접근 설정 열기",false);add(access,accessButton,10,0);accessButton.setOnClickListener(view->openNotificationAccess(this));
        add(access,text("스위치가 회색이면 앱 정보를 열고 오른쪽 위 ⋮에서 ‘제한된 설정 허용’을 선택한 뒤 다시 켜 주세요.",12,muted,false),12,0);
        Button restricted=button("앱 정보 열기",false);add(access,restricted,6,0);restricted.setOnClickListener(view->openAppSettings());
        start=button("설정 완료 · 앱 시작",true);add(root,start,24,0);start.setOnClickListener(view->complete());
        add(root,text("앱 안의 설정 버튼에서 이 화면을 다시 열 수 있어요. 저장소 설정에서는 ‘데이터 삭제’를 누르면 저장 구간도 지워집니다.",11,muted,false),14,0);
        updatePermission();checkStorage();
    }
    private TextView text(String content,int size,int color,boolean bold){TextView view=new TextView(this);view.setText(content);view.setTextSize(size);view.setTextColor(color);view.setLineSpacing(dp(3),1);if(bold)view.setTypeface(null,Typeface.BOLD);return view;}
    private LinearLayout card(){LinearLayout view=new LinearLayout(this);view.setOrientation(LinearLayout.VERTICAL);view.setPadding(dp(18),dp(18),dp(18),dp(18));GradientDrawable shape=new GradientDrawable();shape.setColor(Color.rgb(255,255,255));shape.setCornerRadius(dp(16));shape.setStroke(dp(1),Color.rgb(223,230,241));view.setBackground(shape);return view;}
    private Button button(String label,boolean primary){Button view=new Button(this);view.setText(label);view.setAllCaps(false);view.setTextSize(14);view.setMinHeight(dp(48));view.setPadding(dp(12),dp(4),dp(12),dp(4));view.setTextColor(primary?Color.rgb(255,255,255):mint);GradientDrawable shape=new GradientDrawable();shape.setColor(primary?mint:Color.rgb(234,241,255));shape.setCornerRadius(dp(10));view.setBackground(shape);return view;}
    private void add(LinearLayout parent,View child,int top,int bottom){LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);params.topMargin=dp(top);params.bottomMargin=dp(bottom);parent.addView(child,params);}
    private void updatePermission(){if(overlayStatus==null)return;boolean allowed=Settings.canDrawOverlays(this);overlayStatus.setText(allowed?"✓ 표시 허용됨":"설정 필요 · 아직 허용되지 않았어요");boolean listening=YouTubeRemote.hasAccess(this);accessStatus.setText(listening?"✓ 알림 접근 허용됨":"설정 필요 · 허용하지 않으면 유튜브를 찾지 못해요");accessStatus.setTextColor(listening?mint:Color.rgb(166,41,58));updateStart();}
    private void updateStart(){if(start!=null){start.setEnabled(storageOk&&Settings.canDrawOverlays(this));start.setAlpha(start.isEnabled()?1f:.45f);}}
    private void checkStorage(){if(checking)return;checking=true;retry.setEnabled(false);storageStatus.setText("저장 기능 점검 중…");worker.execute(()->{
        boolean success=false;String error="";SharedPreferences preferences=getSharedPreferences("MainActivity",MODE_PRIVATE);String key="setup_probe_"+UUID.randomUUID(),value=UUID.randomUUID().toString();
        try{success=preferences.edit().putString(key,value).commit()&&value.equals(preferences.getString(key,null));if(!success)error="쓰기 또는 읽기에 실패했어요.";}catch(Exception problem){error=problem.getMessage();}finally{try{preferences.edit().remove(key).commit();}catch(Exception ignored){}}
        final boolean passed=success;final String detail=error;runOnUiThread(()->{if(isFinishing()||isDestroyed())return;checking=false;storageOk=passed;retry.setEnabled(true);storageStatus.setText(passed?"✓ 저장·읽기 확인 완료":"저장 점검 실패 · "+detail);storageStatus.setTextColor(passed?mint:Color.rgb(166,41,58));updateStart();});
    });}
    private void openOverlaySettings(){try{startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));}catch(Exception error){Toast.makeText(this,"기기 설정에서 ‘다른 앱 위에 표시’를 찾아주세요.",Toast.LENGTH_LONG).show();}}
    /** Opens the app's own notification-access switch where supported, else the list. */
    static void openNotificationAccess(Context context){
        Intent list=new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if(android.os.Build.VERSION.SDK_INT>=30){
            Intent detail=new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,new android.content.ComponentName(context,MediaAccessService.class).flattenToString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try{context.startActivity(detail);return;}catch(Exception unsupported){}
        }
        try{context.startActivity(list);}catch(Exception error){Toast.makeText(context,"기기 설정에서 ‘알림 접근’ 또는 ‘기기 및 앱 알림’을 찾아 유튜브구간반복을 켜 주세요.",Toast.LENGTH_LONG).show();}
    }
    static void openAppDetails(Context context){try{context.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(Exception error){Toast.makeText(context,"앱 정보를 열지 못했어요.",Toast.LENGTH_LONG).show();}}
    private void openAppSettings(){try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(Exception error){Toast.makeText(this,"앱 설정을 열지 못했어요.",Toast.LENGTH_LONG).show();}}
    private void complete(){if(!getSharedPreferences("onboarding",MODE_PRIVATE).edit().putBoolean("complete_v4",true).commit()){Toast.makeText(this,"시작 설정을 저장하지 못했어요.",Toast.LENGTH_LONG).show();return;}startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));finish();}
    @Override protected void onResume(){super.onResume();updatePermission();}
    @Override protected void onDestroy(){worker.shutdown();super.onDestroy();}
}

