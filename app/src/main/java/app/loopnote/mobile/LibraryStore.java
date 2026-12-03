package app.loopnote.mobile;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
/** Serializes per-video updates across the activity and overlay WebViews. */
final class LibraryStore {
 private static SharedPreferences prefs(Context c){return c.getSharedPreferences("MainActivity",0);}
 static synchronized String load(Context c)throws Exception{SharedPreferences p=prefs(c);JSONArray a=new JSONArray(p.getString("library","[]"));JSONArray clean=new JSONArray();
  // Skip malformed entries instead of failing the whole library (one bad item used to block every load/save).
  for(int i=0;i<a.length();i++){JSONObject v=a.optJSONObject(i);String id=v==null?"":v.optString("id","");if(!id.matches("[A-Za-z0-9_-]{11}"))continue;v.put("rev",p.getLong("video_rev_"+id,v.optLong("rev",0)));clean.put(v);}return clean.toString();}
 static synchronized long saveVideo(Context c,String id,String value,long expected)throws Exception{
  if(!id.matches("[A-Za-z0-9_-]{11}"))throw new Exception("영상 ID를 확인해 주세요.");
  SharedPreferences p=prefs(c);JSONArray old=new JSONArray(load(c)),next=new JSONArray();long revision=p.getLong("video_rev_"+id,0);
  boolean exists=false;
  for(int i=0;i<old.length();i++){JSONObject v=old.getJSONObject(i);if(v.getString("id").equals(id)){exists=true;revision=Math.max(revision,v.optLong("rev",0));}else next.put(v);}
  // A deleted video keeps its revision counter; re-creating it (expected 0) must not look like a conflict.
  if(!exists&&expected==0&&value!=null)expected=revision;
  if(expected!=revision)throw new Exception("다른 창에서 이 영상의 북마크가 바뀌었어요. 앱 또는 공유 창을 다시 열어 최신 정보를 불러와 주세요.");
  long updated=revision+1;if(value!=null){JSONObject video=new JSONObject(value);if(!id.equals(video.getString("id")))throw new Exception("다른 영상의 구간은 저장할 수 없어요.");video.getJSONArray("loops");video.put("rev",updated);next.put(video);}
  String encoded=next.toString();if(encoded.length()>4000000)throw new Exception("저장할 구간 정보가 너무 커요.");
  if(!p.edit().putString("library",encoded).putLong("video_rev_"+id,updated).commit()||!encoded.equals(p.getString("library",null)))throw new Exception("기기 저장소에 저장하지 못했어요.");return updated;
 }
}