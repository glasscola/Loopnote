package app.loopnote.mobile;

/** Compatibility entry for old shortcuts. The service owns the overlay. */
public final class SharePopupActivity extends android.app.Activity {
    @Override public void onCreate(android.os.Bundle state){super.onCreate(state);startForegroundService(new android.content.Intent(this,FloatingBubbleService.class).setAction(FloatingBubbleService.ACTION_OPEN));finish();}
}
