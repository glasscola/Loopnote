package app.loopnote.mobile;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.media.browse.MediaBrowser;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.List;

/** Controls the original YouTube session. Never plays or requests audio focus. */
public final class YouTubeRemote {
    private static YouTubeRemote instance;
    public static synchronized YouTubeRemote get(Context context){if(instance==null)instance=new YouTubeRemote(context.getApplicationContext());return instance;}
    private final Context context;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private MediaController controller;
    private MediaBrowser browser;
    private boolean connecting;
    private int connectionGeneration;
    private long lastConnectAttempt;
    private String connectionError="";
    private String videoId="",identity="",error="";
    private boolean active,seeking,verified,acknowledged,awaitingPlay,checkingEnd,resumeOnly;
    private long start,end,seekIssued,seekTarget,playIssued,endCheckIssued,lastActualPosition,progressIssued;
    private PlaybackState lastTimeline;
    private PlaybackState seekAcknowledgement;
    private MediaController observedController;
    private BookmarkSequence sequence;
    private Object playbackOwner;
    private String sharedVideoId="", sharedIdentity="";
    private long completed,seekCommands,pauseCommands,playCommands;
    /** YouTube briefly drops metadata/position while buffering; only fail if it lasts this long. */
    private static final long GLITCH_GRACE_MS = 2500;
    private long glitchSince;
    private JSONObject lastSnapshot;
    private final MediaController.Callback playbackCallback = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState update) {
            if (!active || !seeking || update == null) return;
            int playback = update.getState();
            if ((playback == PlaybackState.STATE_PLAYING || playback == PlaybackState.STATE_PAUSED)
                    && seekConfirmed(update, SystemClock.elapsedRealtime())) {
                seekAcknowledgement = update;
            }
        }
    };
    private final Runnable ticker=new Runnable(){@Override public void run(){if(!active)return;try{step();}catch(Exception problem){fail(problem.getMessage());}if(active)handler.postDelayed(this,20);}};
    private YouTubeRemote(Context context){this.context=context;}
    /** Uses only the exported platform MediaBrowserService; no notification access. */
    public void prepare(){
        if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(()->prepare());return;}
        if(browser!=null&&(browser.isConnected()||connecting))return;
        long now=SystemClock.elapsedRealtime();if(lastConnectAttempt>0&&now-lastConnectAttempt<5000)return;lastConnectAttempt=now;
        if(browser!=null){browser.disconnect();browser=null;}
        List<ResolveInfo> found=context.getPackageManager().queryIntentServices(new Intent("android.media.browse.MediaBrowserService").setPackage("com.google.android.youtube"),0);
        ComponentName component=null;for(ResolveInfo info:found){if(info.serviceInfo!=null&&info.serviceInfo.exported&&"com.google.android.youtube".equals(info.serviceInfo.packageName)&&(info.serviceInfo.permission==null||context.checkSelfPermission(info.serviceInfo.permission)==android.content.pm.PackageManager.PERMISSION_GRANTED)){component=new ComponentName(info.serviceInfo.packageName,info.serviceInfo.name);break;}}
        if(component==null){connectionError="이 유튜브 버전은 외부 재생 연결을 제공하지 않아요.";return;}
        final int generation=++connectionGeneration;connecting=true;connectionError="";
        browser=new MediaBrowser(context,component,new MediaBrowser.ConnectionCallback(){
            @Override public void onConnected(){if(generation!=connectionGeneration)return;connecting=false;connectionError="";}
            @Override public void onConnectionFailed(){if(generation!=connectionGeneration)return;connecting=false;connectionError="유튜브가 재생 연결을 허용하지 않았어요. 유튜브를 재생한 뒤 다시 시도해 주세요.";ErrorLog.add(context,"연결",connectionError);if(active)fail(connectionError);}
            @Override public void onConnectionSuspended(){if(generation!=connectionGeneration)return;connecting=false;connectionError="유튜브 연결이 종료됐어요. 영상을 재생한 뒤 다시 공유해 주세요.";ErrorLog.add(context,"연결",connectionError);if(active)fail(connectionError);}
        },null);
        try{browser.connect();handler.postDelayed(()->{if(generation==connectionGeneration&&connecting){connecting=false;connectionError="유튜브 연결 응답이 없어요. 유튜브에서 영상을 재생해 주세요.";ErrorLog.add(context,"연결",connectionError);browser.disconnect();if(active)fail(connectionError);}},8000);}catch(Exception problem){connecting=false;connectionError="유튜브 연결을 시작하지 못했어요.";}
    }
    public String connectionStatus(){if(browser!=null&&browser.isConnected())return "✓ 유튜브 서비스 연결됨";return connecting?"유튜브 연결 확인 중…":connectionError.isEmpty()?"유튜브를 열고 영상을 공유해 주세요.":connectionError;}
    public void disconnect(){beginShare("");connectionGeneration++;connecting=false;lastConnectAttempt=0;connectionError="";error="";completed=0;acknowledged=false;verified=false;if(browser!=null)browser.disconnect();browser=null;controller=null;identity="";videoId="";}
    public void beginShare(String id) {
        stop();
        playbackOwner = null;
        sharedVideoId = id;
        sharedIdentity = "";
        lastSnapshot = null;
        completed = 0;
        error = "";
    }
    private String identity(MediaController candidate) {
        String id = publishedId(candidate);
        if (id != null) return id;
        MediaMetadata metadata = candidate.getMetadata();
        if (metadata == null) return "";
        String title = metadata.getString(MediaMetadata.METADATA_KEY_TITLE);
        if (title == null || title.isEmpty()) return "";
        return title + "|" + metadata.getString(MediaMetadata.METADATA_KEY_ARTIST);
    }
    private String publishedId(MediaController candidate){MediaMetadata data=candidate.getMetadata();if(data==null)return null;String id=data.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);if(id==null)return null;if(id.matches("[A-Za-z0-9_-]{11}"))return id;java.util.regex.Matcher m=java.util.regex.Pattern.compile("(?:v=|youtu\\.be/|yt:video:)([A-Za-z0-9_-]{11})").matcher(id);return m.find()?m.group(1):null;}
    private PlaybackState state()throws Exception{if(controller==null)throw new Exception("유튜브를 재생한 뒤 다시 공유해 주세요.");PlaybackState state=controller.getPlaybackState();if(state!=null&&state.getState()==PlaybackState.STATE_ERROR)throw new Exception("유튜브 원본 영상에서 재생 오류가 발생했어요. 유튜브에서 재생을 확인해 주세요.");if(state==null||state.getPosition()<0)throw new Exception("유튜브가 현재 시간을 제공하지 않아요.");return state;}
    private long position(PlaybackState state){long value=state.getPosition();if(state.getState()==PlaybackState.STATE_PLAYING&&state.getLastPositionUpdateTime()>0)value+=(long)((SystemClock.elapsedRealtime()-state.getLastPositionUpdateTime())*state.getPlaybackSpeed());return Math.max(0,value);}
    private void bind(String id,boolean shared)throws Exception{
        prepare();if(browser==null||!browser.isConnected())throw new Exception(connectionError.isEmpty()?"유튜브 연결 중이에요. 잠시 후 다시 눌러주세요.":connectionError);
        android.media.session.MediaSession.Token token = browser.getSessionToken();
        if (token == null) throw new Exception("유튜브 재생 세션을 찾지 못했어요. 유튜브에서 영상을 재생해 주세요.");
        MediaController found = controller != null && controller.getSessionToken().equals(token)
            ? controller : new MediaController(context, token);
        if(!"com.google.android.youtube".equals(found.getPackageName()))throw new Exception("유튜브 재생 연결을 확인할 수 없어요.");
        String published=publishedId(found);
        if(published!=null&&!published.equals(id))throw new Exception("공유한 영상과 유튜브의 현재 영상이 달라요. 해당 영상을 다시 공유해 주세요.");
        if(published==null&&!shared)throw new Exception("영상 일치를 확인할 수 없어요. 유튜브에서 해당 영상을 다시 공유해 주세요.");
        String signature=identity(found);
        if (signature.isEmpty()) {
            // Metadata gaps are transient; keep the identity we already verified for this session.
            if (found == controller && videoId.equals(id) && !identity.isEmpty()) signature = identity;
            else throw new Exception("유튜브가 영상 정보를 제공하지 않아 안전하게 연결할 수 없어요.");
        }
        if (published == null) {
            if (!id.equals(sharedVideoId) || (!sharedIdentity.isEmpty() && !sharedIdentity.equals(signature))) {
                throw new Exception("현재 영상에서 공유 → Loopnote로 다시 열어 주세요.");
            }
            sharedIdentity = signature;
        }
        boolean changed=controller!=null&&(!videoId.equals(id)||!controller.getSessionToken().equals(found.getSessionToken())||!identity.equals(signature));
        if(active&&changed){fail("유튜브 영상 또는 세션이 바뀌어 반복을 중지했어요.");throw new Exception(error);}
        if(changed){completed=0;error="";}
        controller=found;videoId=id;identity=signature;verified=published!=null;state();
    }
    public JSONObject snapshot(String id,boolean shared)throws Exception{
        if (active) {
            if (!videoId.equals(id)) throw new Exception("현재 재생 중인 영상에서 북마크를 열어 주세요.");
            // While looping, the ticker already verifies the session (with a grace
            // period). Re-binding here would stop playback on a momentary metadata gap.
            try {
                return lastSnapshot = snapshot();
            } catch (Exception problem) {
                if (lastSnapshot == null) throw problem;
                return new JSONObject(lastSnapshot.toString()).put("active", active).put("error", error);
            }
        }
        bind(id,shared);
        return lastSnapshot = snapshot();
    }
    private JSONObject snapshot()throws Exception{
        PlaybackState state=state();MediaMetadata data=controller.getMetadata();return new JSONObject().put("positionMs",position(state)).put("speed",state.getPlaybackSpeed()).put("playing",state.getState()==PlaybackState.STATE_PLAYING).put("canSeek",(state.getActions()&PlaybackState.ACTION_SEEK_TO)!=0).put("durationMs",data==null?0:data.getLong(MediaMetadata.METADATA_KEY_DURATION)).put("title",data==null||data.getString(MediaMetadata.METADATA_KEY_TITLE)==null?"":data.getString(MediaMetadata.METADATA_KEY_TITLE)).put("active",active).put("confirmed",acknowledged).put("completed",completed).put("rangeIndex",sequence==null?0:sequence.index).put("verified",verified).put("error",error).put("seekCommands",seekCommands).put("pauseCommands",pauseCommands).put("playCommands",playCommands);
    }
    public JSONObject start(Object owner,String id,boolean shared,long a,long b,int repetitions)throws Exception{
        JSONArray ranges = new JSONArray().put(new JSONObject().put("startMs", a).put("endMs", b));
        return startSequence(owner, id, shared, ranges, repetitions);
    }
    public JSONObject startSequence(Object owner,String id,boolean shared,JSONArray ranges,int repetitions)throws Exception {
        if (active && playbackOwner != owner) {
            throw new Exception("다른 Loopnote 창에서 반복 중이에요. 그 창에서 먼저 반복을 꺼 주세요.");
        }
        try {
            stop();
            playbackOwner = owner;
            return startInternal(id, shared, new BookmarkSequence(ranges, repetitions));
        } catch (Exception problem) {
            fail(problem.getMessage());
            throw problem;
        }
    }
    private JSONObject startInternal(String id,boolean shared,BookmarkSequence plan)throws Exception{
        bind(id,shared);PlaybackState state=state();
        if((state.getActions()&PlaybackState.ACTION_SEEK_TO)==0)throw new Exception("현재 유튜브 세션이 구간 이동을 지원하지 않아요.");
        if(plan.count>0&&(state.getActions()&PlaybackState.ACTION_PAUSE)==0)throw new Exception("이 세션은 구간 끝에서 멈추는 동작을 지원하지 않아요.");
        long duration=controller.getMetadata()==null?0:controller.getMetadata().getLong(MediaMetadata.METADATA_KEY_DURATION);if (duration > 0) {
            for (long rangeEnd : plan.ends) {
                if (rangeEnd > duration) throw new Exception("선택한 구간의 끝이 영상 길이를 넘었어요.");
            }
        }
        if(state.getState()!=PlaybackState.STATE_PLAYING&&(state.getActions()&PlaybackState.ACTION_PLAY)==0)throw new Exception("유튜브에서 영상을 먼저 재생해 주세요.");
        sequence=plan;start=plan.starts[0];end=plan.ends[0];completed=0;seekCommands=0;pauseCommands=0;playCommands=0;error="";acknowledged=false;active=true;awaitingPlay=state.getState()!=PlaybackState.STATE_PLAYING;
        observedController = controller;
        observedController.registerCallback(playbackCallback, handler);
        // YouTube may recreate its player when resuming. A seek sent before that
        // recreation is lost, so wait for PLAYING before sending the first seek.
        if(awaitingPlay){playIssued=SystemClock.elapsedRealtime();play();}else seek(start);
        handler.postDelayed(ticker,20);return snapshot();
    }
    private void play(){playCommands++;controller.getTransportControls().play();}
    private void pause(){pauseCommands++;controller.getTransportControls().pause();}
    private void seek(long target){
        seeking = true;
        acknowledged = false;
        lastTimeline = null;
        seekAcknowledgement = null;
        seekIssued = SystemClock.elapsedRealtime();
        progressIssued = seekIssued;
        lastActualPosition = target;
        seekTarget = target;
        seekCommands++;
        controller.getTransportControls().seekTo(target);
    }

    private boolean seekConfirmed(PlaybackState state, long now) {
        long sampledAt = state.getLastPositionUpdateTime();
        if (sampledAt < seekIssued || sampledAt > now) return false;
        long tolerance = Math.max(35, Math.min(150, (end - start) / 4));
        long raw = state.getPosition();
        if (Math.abs(raw - seekTarget) <= tolerance) return true;
        // A source can first report the new position after it has already played
        // several frames. Keep this window narrower than the selected range.
        long advanced = (long) ((sampledAt - seekIssued) * Math.max(0f, state.getPlaybackSpeed()));
        return raw >= seekTarget && raw < end && raw - seekTarget <= advanced + tolerance;
    }

    private boolean movedOutsideRange(PlaybackState state) {
        PlaybackState previous = lastTimeline;
        long sampledAt = state.getLastPositionUpdateTime();
        if (previous == null || sampledAt <= 0) {
            lastTimeline = state;
            return false;
        }
        long previousAt = previous.getLastPositionUpdateTime();
        if (sampledAt <= previousAt) return false;
        lastTimeline = state;
        long raw = state.getPosition();
        // Ordinary endpoint overshoot is expected. A large position discontinuity
        // in a fresh sample indicates that the user/player jumped away.
        long expected = previous.getPosition();
        if (previous.getState() == PlaybackState.STATE_PLAYING) {
            expected += (long) ((sampledAt - previousAt) * previous.getPlaybackSpeed());
        }
        return (raw < start - 150 || raw > end + 150)
            && Math.abs(raw - expected) > 450;
    }

    private void step()throws Exception{
        if(browser==null||!browser.isConnected())throw new Exception("유튜브 연결이 종료되어 반복을 중지했어요.");
        long now=SystemClock.elapsedRealtime();
        String glitch = transientProblem();
        if (glitch != null) {
            if (glitchSince == 0) glitchSince = now;
            if (now - glitchSince > GLITCH_GRACE_MS) throw new Exception(glitch);
            return;
        }
        glitchSince = 0;
        PlaybackState state=state();long p=position(state);
        int playback = state.getState();
        if (playback == PlaybackState.STATE_SKIPPING_TO_NEXT
                || playback == PlaybackState.STATE_SKIPPING_TO_PREVIOUS
                || playback == PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM) {
            throw new Exception("유튜브 영상이 바뀌어 반복을 중지했어요.");
        }
        if (!seeking && !awaitingPlay && movedOutsideRange(state)) {
            throw new Exception("반복 구간 밖으로 이동해 반복을 껐어요.");
        }
        if(checkingEnd){
            if((state.getState()==PlaybackState.STATE_PAUSED||state.getState()==PlaybackState.STATE_STOPPED)&&now-endCheckIssued>=80){
                checkingEnd=false;
                // YouTube can publish PLAYING while its underlying player has
                // stalled. Only count a pass after PAUSE reports the actual end.
                long tolerance=Math.max(10,Math.min(100,(end-start)/10));
                if(state.getPosition()<end-tolerance){
                    // A seek may be acknowledged before buffered frames resume.
                    // Rebase from the actual paused position and let the rest
                    // play; never count buffered/stalled time as a finished pass.
                    if(state.getPosition()>lastActualPosition+tolerance){lastActualPosition=state.getPosition();progressIssued=now;}
                    if(state.getPosition()<start-tolerance||now-progressIssued>15000)throw new Exception("유튜브 실제 재생 위치가 끝 시간에 도달하지 않았어요. 원본 영상의 재생 상태를 확인해 주세요.");
                    resumeOnly=true;awaitingPlay=true;playIssued=now;play();return;
                }
                // Remote pause delivery may overshoot on a busy device. A late
                // endpoint is a completed pass, not a reason to disable looping.
                completed++;
                stop();
                return;
            }
            if(now-endCheckIssued>5000)throw new Exception("유튜브의 실제 정지 위치를 확인하지 못해 반복을 중지했어요.");
            return;
        }
        if(awaitingPlay){if(state.getState()==PlaybackState.STATE_PLAYING){awaitingPlay=false;if(resumeOnly)resumeOnly=false;else seek(start);return;}else if(now-playIssued>5000)throw new Exception("유튜브가 재생 명령에 응답하지 않았어요. 유튜브에서 직접 재생한 뒤 다시 시도해 주세요.");else return;}
        if (playback == PlaybackState.STATE_BUFFERING || playback == PlaybackState.STATE_CONNECTING) {
            if (seeking && now - seekIssued >= 15000) {
                throw new Exception("유튜브의 구간 로딩이 지연되어 반복을 중지했어요.");
            }
            return;
        }
        if(seeking){
            if (seekAcknowledgement != null || seekConfirmed(state, now)) {
                seeking = false;
                acknowledged = true;
                lastTimeline = seekAcknowledgement == null ? state : seekAcknowledgement;
                seekAcknowledgement = null;
                if (movedOutsideRange(state)) throw new Exception("반복 구간 밖으로 이동해 반복을 껐어요.");
            } else if (now-seekIssued>15000) {
                throw new Exception("유튜브가 구간 이동에 응답하지 않아 반복을 중지했어요.");
            } else return;
        }
        if (playback == PlaybackState.STATE_STOPPED || playback == PlaybackState.STATE_NONE) {
            if (sequence.isFinalRange() && state.getPosition() >= end) {
                completed++;
                stop();
                return;
            }
            throw new Exception("유튜브 재생이 종료되어 반복을 중지했어요.");
        }
        if(playback!=PlaybackState.STATE_PLAYING)return;
        if(p>=end){
            if (sequence.isFinalRange()) {
                checkingEnd=true;endCheckIssued=now;pause();
            } else {
                if ((state.getActions() & PlaybackState.ACTION_SEEK_TO) == 0) {
                    throw new Exception("현재 구간에서 유튜브 이동 제어가 중단됐어요.");
                }
                sequence.advance();
                completed = sequence.completed;
                start = sequence.starts[sequence.index];
                end = sequence.ends[sequence.index];
                seek(start);
            }
        }
    }
    /** Problems YouTube often reports for a moment while buffering or reloading its player. */
    private String transientProblem() {
        if (!controller.getSessionToken().equals(browser.getSessionToken())) {
            return "유튜브 재생 세션이 바뀌어 반복을 중지했어요.";
        }
        String current = identity(controller);
        if (!identity.equals(current)) {
            return current.isEmpty() ? "유튜브가 영상 정보를 보내지 않아 반복을 중지했어요."
                : "유튜브 영상이 바뀌어 반복을 중지했어요.";
        }
        PlaybackState state = controller.getPlaybackState();
        if (state == null || state.getPosition() < 0) return "유튜브가 현재 시간을 제공하지 않아요.";
        if (state.getState() == PlaybackState.STATE_ERROR) {
            return "유튜브 원본 영상에서 재생 오류가 발생했어요. 유튜브에서 재생을 확인해 주세요.";
        }
        return null;
    }
    public void stop(){
        active=false;
        glitchSince=0;
        sequence=null;
        lastTimeline=null;
        seekAcknowledgement=null;
        seeking=false;
        awaitingPlay=false;
        checkingEnd=false;
        resumeOnly=false;
        handler.removeCallbacks(ticker);
        if (observedController != null) {
            observedController.unregisterCallback(playbackCallback);
            observedController = null;
        }
    }
    public boolean stopForOwner(Object owner) {
        if (playbackOwner != owner) return false;
        stop();
        playbackOwner = null;
        completed = 0;
        error = "";
        return true;
    }
    private void fail(String reason){stop();error=reason==null?"유튜브 제어 연결이 끊겼어요.":reason;ErrorLog.add(context,"반복",error);}
}
