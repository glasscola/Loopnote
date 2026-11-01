package app.loopnote.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Toast;

/** Receives the Sharesheet selection, then immediately returns to YouTube. */
public final class ShareEntryActivity extends Activity {
    private boolean settingsOpened, completed;
    private String sharedText;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        sharedText=getIntent().getStringExtra(Intent.EXTRA_TEXT);
        if(state!=null)settingsOpened=state.getBoolean("settingsOpened");
        if(Settings.canDrawOverlays(this)){startBubble();return;}
        if(!settingsOpened)new AlertDialog.Builder(this)
            .setTitle("화면 위에 표시")
            .setMessage("작은 창을 열려면 ‘다른 앱 위에 표시’를 허용해 주세요.")
            .setPositiveButton("설정으로 이동",(dialog,which)->{
                try{settingsOpened=true;startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));}
                catch(Exception error){Toast.makeText(this,"기기 설정에서 Loopnote의 ‘다른 앱 위에 표시’를 허용해 주세요.",Toast.LENGTH_LONG).show();finish();}
            }).setNegativeButton("취소",(dialog,which)->finish()).setOnCancelListener(dialog->finish()).show();
    }
    @Override protected void onResume(){super.onResume();if(settingsOpened&&!completed){if(Settings.canDrawOverlays(this))startBubble();else{Toast.makeText(this,"아이콘 표시 권한이 허용되지 않았어요. 다시 공유하면 설정할 수 있어요.",Toast.LENGTH_LONG).show();finish();}}}
    private void startBubble(){
        if(completed)return;completed=true;
        Intent service=new Intent(this,FloatingBubbleService.class).setAction(sharedText==null?FloatingBubbleService.ACTION_SHOW:FloatingBubbleService.ACTION_SHARE);
        if(sharedText!=null)service.putExtra(Intent.EXTRA_TEXT,sharedText);
        try{startForegroundService(service);}catch(Exception error){Toast.makeText(this,"아이콘을 시작하지 못했어요. 앱을 다시 열어주세요.",Toast.LENGTH_LONG).show();}
        finish();
    }
    @Override protected void onSaveInstanceState(Bundle state){state.putBoolean("settingsOpened",settingsOpened);super.onSaveInstanceState(state);}
}
