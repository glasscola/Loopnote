package app.loopnote.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Keeps the last few errors on the device so users can copy them into a bug report. */
final class ErrorLog {
    private static final int MAX_ENTRIES = 30;
    /** The same message within this window bumps a counter instead of adding a row. */
    private static final long REPEAT_WINDOW_MS = 60_000;

    private ErrorLog() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("error_log", 0);
    }

    static synchronized void add(Context context, String where, String message) {
        try {
            String text = message == null || message.isEmpty() ? "알 수 없는 오류" : message;
            if (text.length() > 500) text = text.substring(0, 500);
            SharedPreferences p = prefs(context);
            JSONArray entries = new JSONArray(p.getString("entries", "[]"));
            long now = System.currentTimeMillis();
            JSONObject last = entries.length() == 0 ? null : entries.getJSONObject(entries.length() - 1);
            if (last != null && text.equals(last.optString("message")) && where.equals(last.optString("where"))
                    && now - last.optLong("at") < REPEAT_WINDOW_MS) {
                last.put("at", now).put("count", last.optInt("count", 1) + 1);
            } else {
                entries.put(new JSONObject().put("at", now).put("where", where).put("message", text).put("count", 1));
            }
            JSONArray trimmed = new JSONArray();
            for (int i = Math.max(0, entries.length() - MAX_ENTRIES); i < entries.length(); i++) trimmed.put(entries.get(i));
            p.edit().putString("entries", trimmed.toString()).apply();
        } catch (Exception ignored) {
            // Logging must never cause a second failure.
        }
    }

    static synchronized int count(Context context) {
        try { return new JSONArray(prefs(context).getString("entries", "[]")).length(); }
        catch (Exception e) { return 0; }
    }

    static synchronized String text(Context context) {
        StringBuilder out = new StringBuilder();
        out.append("Loopnote ").append(versionName(context))
           .append(" · Android ").append(Build.VERSION.RELEASE)
           .append(" · ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append('\n');
        try {
            JSONArray entries = new JSONArray(prefs(context).getString("entries", "[]"));
            if (entries.length() == 0) return out.append("기록된 오류 없음").toString();
            SimpleDateFormat format = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.KOREA);
            for (int i = entries.length() - 1; i >= 0; i--) {
                JSONObject e = entries.getJSONObject(i);
                out.append(format.format(new Date(e.optLong("at")))).append(" [").append(e.optString("where")).append("] ")
                   .append(e.optString("message"));
                if (e.optInt("count", 1) > 1) out.append(" (×").append(e.optInt("count")).append(')');
                out.append('\n');
            }
        } catch (Exception e) {
            out.append("오류 기록을 읽지 못했어요.");
        }
        return out.toString();
    }

    static String versionName(Context context) {
        try { return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName; }
        catch (Exception e) { return "?"; }
    }
}
