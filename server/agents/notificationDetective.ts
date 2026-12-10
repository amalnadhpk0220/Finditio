import crypto from 'node:crypto';
import type { Notification, NotificationType } from '../../src/types.ts';

/**
 * Notification Detective Agent: constructs typed match, claim, and recovery alert notifications.
 */
export function buildNotification(params: {
  userId: string;
  message: string;
  type: NotificationType;
  relatedMatchId?: string;
}): Notification {
  return {
    id: `notif-${crypto.randomUUID().slice(0, 8)}`,
    user_id: params.userId,
    message: params.message,
    type: params.type,
    related_match_id: params.relatedMatchId,
    is_read: false,
    created_at: new Date().toISOString(),
  };
}
