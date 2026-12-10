import { useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { ItemImage } from '../components/ItemImage';
import type { Screen } from '../components/TopNav';
import type { EnrichedMatch, Notification, Profile, Report } from '../types';

interface DashboardPageProps {
  user: Profile;
  reports: Report[];
  matches: EnrichedMatch[];
  notifications: Notification[];
  onNavigate: (screen: Screen) => void;
  onSelectMatch: (matchId: string) => void;
  onScanMatches: () => Promise<void>;
}

export function DashboardPage({
  user,
  reports,
  matches,
  notifications,
  onNavigate,
  onSelectMatch,
  onScanMatches,
}: DashboardPageProps) {
  const [filter, setFilter] = useState<'mine' | 'all'>('mine');
  const [scanning, setScanning] = useState(false);

  const myReports = reports.filter((r) => r.user_id === user.id);
  const visibleReports = filter === 'mine' ? myReports : reports;
  const myMatches = matches.filter(
    (m) => m.lost_report.user_id === user.id || m.found_report.user_id === user.id,
  );
  const unreadAlerts = notifications.filter((n) => !n.is_read);

  const handleScan = async () => {
    setScanning(true);
    try {
      await onScanMatches();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Signed in as {user.full_name} · {user.role === 'admin' ? 'Authorised Admin' : 'Student Reporter'}
          </p>
          <h1 className="text-2xl font-display font-bold text-slate-900 mt-1">Campus Recovery Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Report Lost Item
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Report Found Item
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={handleScan}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning...' : 'Run Match Scan'}
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-600">My Active Reports</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900">{myReports.length}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-600">Relevant Matches</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900">{myMatches.length}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-600">Unread Alerts</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-cyan-800">{unreadAlerts.length}</p>
        </div>
      </div>

      {/* Top Match Spotlight */}
      {myMatches.length > 0 && (
        <section aria-labelledby="dashboard-matches-heading" className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 id="dashboard-matches-heading" className="text-base font-display font-semibold text-slate-900">
                Your Potential Matches
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Pairs identified by Matching Detective with weighted attribute, description, location, and time scoring.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="text-xs font-semibold text-cyan-800 hover:text-cyan-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All →
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {myMatches.slice(0, 3).map((match) => (
              <div key={match.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-16 h-12 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                    <ItemImage
                      src={match.found_report.image_path}
                      alt={match.found_report.item_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span className="font-mono tabular-nums font-semibold text-cyan-800">
                        {Math.round(match.score)}% match
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{match.status.replace('_', ' ')}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                      {match.lost_report.item_name} ↔ {match.found_report.item_name}
                    </p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">{match.found_report.location}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectMatch(match.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Verification
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Reports Directory */}
      <section aria-labelledby="dashboard-reports-heading" className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <h2 id="dashboard-reports-heading" className="text-base font-display font-semibold text-slate-900">
            Submitted Reports
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setFilter('mine')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                filter === 'mine' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Reports ({myReports.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Campus ({reports.length})
            </button>
          </div>
        </div>

        {visibleReports.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-slate-600">You have not submitted any lost or found reports yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              Report Lost Item
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleReports.map((report) => (
              <div key={report.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-20 h-16 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                    <ItemImage
                      src={report.image_path}
                      alt={report.item_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 uppercase">{report.type}</span>
                      <span aria-hidden="true">·</span>
                      <span>{report.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{report.status}</span>
                      {report.ai_attributes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-800">AI Analysed</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5 truncate">{report.item_name}</h3>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">{report.description}</p>
                    <p className="text-xs text-slate-600 mt-1">{report.location}</p>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                  {new Date(report.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
