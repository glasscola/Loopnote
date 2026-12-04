package app.loopnote.mobile;

import android.service.notification.NotificationListenerService;

/**
 * Exists only so Android lets Loopnote see the media session YouTube already
 * publishes (MediaSessionManager.getActiveSessions). It reads no notifications.
 */
public final class MediaAccessService extends NotificationListenerService {}
