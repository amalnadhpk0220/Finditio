import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../services/api';
import type { Notification } from '../types';

interface NotificationsPageProps {
  notifications: Notification[];
  onRefresh: () => Promise<void>;
  onSelectMatch: (matchId: string) => void;
}

export function NotificationsPage({ notifications, onRefresh, onSelectMatch }: NotificationsPageProps) {
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markRead = async (id?: string) => {
    await api.markNotificationRead(id);
    await onRefresh();
  };

  return (
    <section aria-labelledby="notifications-heading" className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 id="notifications-heading" className="text-2xl font-display font-bold text-slate-900">
            Notifications
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Alerts from Notification Detective for potential matches, claim reviews, and confirmed recoveries.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => markRead()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div aria-live="polite" className="py-12 text-center">
          <Bell className="w-8 h-8 text-slate-400 mx-auto mb-2" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-sm text-slate-600">No notifications yet for this account.</p>
        </div>
      ) : (
        <div aria-live="polite" className="divide-y divide-slate-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read ? 'opacity-85' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs text-slate-600 flex items-center gap-2">
                  <span className="font-semibold text-cyan-800 capitalize">{n.type.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(n.created_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {!n.is_read && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-900">Unread</span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-900">{n.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.related_match_id && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.is_read) void markRead(n.id);
                      onSelectMatch(n.related_match_id!);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Open Match
                  </button>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
