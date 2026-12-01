package app.loopnote.mobile;

import org.json.JSONArray;
import org.json.JSONObject;

/** Advances through the selected ranges. A repetition is one full pass. */
final class BookmarkSequence {
    final long[] starts;
    final long[] ends;
    final int count;
    int index;
    long completed;

    BookmarkSequence(JSONArray ranges, int count) throws Exception {
        if (ranges.length() == 0 || count < 0 || count > 999) {
            throw new IllegalArgumentException("반복할 구간과 횟수를 확인해 주세요.");
        }
        this.count = count;
        starts = new long[ranges.length()];
        ends = new long[ranges.length()];
        for (int i = 0; i < ranges.length(); i++) {
            JSONObject range = ranges.getJSONObject(i);
            starts[i] = range.getLong("startMs");
            ends[i] = range.getLong("endMs");
            if (starts[i] < 0 || ends[i] <= starts[i]) {
                throw new IllegalArgumentException("구간의 시작과 끝 시간을 확인해 주세요.");
            }
        }
    }

    boolean isFinalRange() {
        return count > 0 && completed + 1 == count && index == starts.length - 1;
    }

    void advance() {
        index++;
        if (index == starts.length) {
            index = 0;
            completed++;
        }
    }
}
