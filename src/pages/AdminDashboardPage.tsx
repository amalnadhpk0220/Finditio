import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Shield, XCircle } from 'lucide-react';
import { ItemImage } from '../components/ItemImage';
import type { Screen } from '../components/TopNav';
import { api } from '../services/api';
import type { Claim, EnrichedMatch, Profile, Report } from '../types';

interface AdminDashboardPageProps {
  user: Profile | null;
  onNavigate: (screen: Screen) => void;
  onActionComplete: () => Promise<void>;
}

type AdminClaim = Claim & {
  match: EnrichedMatch | null;
  secret_details: string | null;
};

export function AdminDashboardPage({ user, onNavigate, onActionComplete }: AdminDashboardPageProps) {
  const [claims, setClaims] = useState<AdminClaim[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [whitelist, setWhitelist] = useState<Array<{ campus_id: string; full_name: string; created_at: string }>>([]);
  const [newCampusId, setNewCampusId] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [whitelistLoading, setWhitelistLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminOverview();
      setClaims(Array.isArray(data?.claims) ? data.claims : []);
      setReports(Array.isArray(data?.reports) ? data.reports : []);
      setWhitelist(Array.isArray(data?.whitelist) ? data.whitelist : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [user?.id, user?.role]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center max-w-xl mx-auto">
        <Shield className="w-8 h-8 text-slate-400 mx-auto mb-3" strokeWidth={1.5} />
        <h1 className="text-xl font-display font-bold text-slate-900">Authorised Admin Access Required</h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Only accounts with the <span className="font-mono text-slate-800">admin</span> role in Supabase
          <span className="font-mono text-slate-800"> profiles</span> can inspect confidential finder secrets and
          confirm item recoveries.
        </p>
        <button
          type="button"
          onClick={() => onNavigate(user ? 'dashboard' : 'admin-auth')}
          className="mt-5 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          {user ? 'Return to Dashboard' : 'Admin Portal Login'}
        </button>
      </div>
    );
  }

  const handleDecision = async (claimId: string, decision: 'approve' | 'reject') => {
    setBusyClaimId(claimId);
    setError(null);
    try {
      await api.confirmRecovery(claimId, decision, notes[claimId]);
      await loadAdminData();
      await onActionComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process recovery decision.');
    } finally {
      setBusyClaimId(null);
    }
  };

  const pendingClaims = claims.filter((c) => c.status === 'pending' || c.status === 'pending_review');
  const recoveredReports = reports.filter((r) => r.status === 'recovered').length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-cyan-800">Authorised Recovery Desk</p>
          <h1 className="text-2xl font-display font-bold text-slate-900 mt-1">Admin Claim &amp; Recovery Console</h1>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="#student-directory"
            onClick={() => {
              const el = document.getElementById('student-directory') as HTMLDetailsElement | null;
              if (el) el.open = true;
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-cyan-900 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Student Directory (Bottom) ↓
          </a>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAdminData()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Claims
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Claims Awaiting Review</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-cyan-800">{pendingClaims.length}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Submitted Claims</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900">{claims.length}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Recovered Reports</p>
          <p className="mt-1 text-2xl font-display font-bold tabular-nums text-emerald-700">{recoveredReports}</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600">
          Loading claims and confidential finder records from Supabase...
        </div>
      ) : claims.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-800">No ownership claims have been submitted yet.</p>
          <p className="text-xs text-slate-500 mt-1">
            When a user submits verification answers on a matched item, the claim and confidential finder details
            appear here for review.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {claims.map((claim) => {
            const match = claim.match;
            const isPending = claim.status === 'pending' || claim.status === 'pending_review';

            return (
              <section
                key={claim.id}
                className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">{claim.id.slice(0, 8)}</span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          claim.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : claim.status === 'rejected'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {claim.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Claimant: <strong className="text-slate-800">{claim.claimant_name}</strong> ({claim.claimant_email || 'No email'}) · Submitted {new Date(claim.created_at).toLocaleString()}
                    </p>
                  </div>
                  {match && (
                    <div className="text-right sm:text-right">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-cyan-100 text-cyan-900">
                        {Math.round(match.score)}% Similarity Match
                      </span>
                    </div>
                  )}
                </div>

                {match && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Lost Report Item</p>
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                          <ItemImage src={match.lost_report.image_path} alt={match.lost_report.item_name} className="w-full h-full object-cover" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{match.lost_report.item_name}</h3>
                          <p className="text-xs text-slate-600 line-clamp-1">{match.lost_report.description}</p>
                          <p className="text-xs text-slate-500 mt-0.5">Location: {match.lost_report.location}</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Found Report Item &amp; Confirmed Secret</p>
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                          <ItemImage src={match.found_report.image_path} alt={match.found_report.item_name} className="w-full h-full object-cover" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{match.found_report.item_name}</h3>
                          <p className="text-xs text-slate-600 line-clamp-1">{match.found_report.description}</p>
                          <p className="text-xs text-slate-500 mt-0.5">Location: {match.found_report.location}</p>
                        </div>
                      </div>
                      {claim.secret_details && (
                        <div className="mt-2 p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          <strong>Confidential Finder Secret:</strong> {claim.secret_details}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Verification Answers &amp; AI Review</h4>
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    {claim.ai_review && (
                      <div className={`p-3 rounded-lg border text-xs ${
                        claim.ai_review.consistent === true
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : claim.ai_review.consistent === false
                            ? 'bg-red-50 border-red-200 text-red-900'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}>
                        <strong>AI Verification Detective Verdict:</strong> {claim.ai_review.summary}
                        {Array.isArray(claim.ai_review.flags) && claim.ai_review.flags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {claim.ai_review.flags.map((flag, idx) => (
                              <span key={idx} className="px-2 py-0.5 rounded bg-white/80 border text-[10px] font-semibold">
                                {flag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-2">
                      {(claim.questions.length ? claim.questions : claim.answers.map((_, i) => `Answer ${i + 1}`)).map((q, qIdx) => (
                        <div key={qIdx} className="text-xs">
                          <p className="font-semibold text-slate-800">{qIdx + 1}. {q}</p>
                          <p className="text-slate-600 mt-0.5 pl-3 border-l-2 border-cyan-400">
                            {claim.answers[qIdx] || <span className="italic text-slate-400">No answer provided</span>}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {isPending ? (
                    <div className="space-y-3 pt-2">
                      <input
                        type="text"
                        placeholder="Optional admin note / verification details (e.g. Verified physical student ID card)"
                        value={notes[claim.id] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [claim.id]: e.target.value })}
                        className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => handleDecision(claim.id, 'approve')}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Confirm Recovery
                        </button>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => handleDecision(claim.id, 'reject')}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          Reject Claim
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                      Finalised as <strong className="uppercase">{claim.status}</strong> by{' '}
                      {claim.reviewed_by || user.full_name}
                      {claim.admin_note ? ` · Note: ${claim.admin_note}` : ''}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Student Directory (Preserved on standby at bottom for future updates) */}
      <details
        id="student-directory"
        className="group bg-slate-50 border border-slate-200 rounded-xl p-5 text-slate-700 transition-all"
      >
        <summary className="flex items-center justify-between cursor-pointer list-none select-none">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-800">
              Authorised Student Campus ID Directory
            </h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200/80 text-slate-600">
              Standby / Future Updates
            </span>
          </div>
          <span className="text-xs text-slate-500 font-medium group-open:hidden">
            Click to expand ↓
          </span>
          <span className="text-xs text-slate-500 font-medium hidden group-open:inline">
            Click to collapse ↑
          </span>
        </summary>

        <div className="pt-4 mt-3 border-t border-slate-200/80 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            This module is preserved on standby for future student ID verification updates. Pre-configured authorised IDs remain stored in this directory.
          </p>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCampusId.trim() || !newFullName.trim()) return;
              setWhitelistLoading(true);
              setError(null);
              try {
                const res = await api.addWhitelistEntry({
                  campus_id: newCampusId.trim(),
                  full_name: newFullName.trim(),
                });
                setWhitelist(Array.isArray(res?.whitelist) ? res.whitelist : []);
                setNewCampusId('');
                setNewFullName('');
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to add whitelist entry.');
              } finally {
                setWhitelistLoading(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-3 items-center"
          >
            <input
              type="text"
              placeholder="Campus ID / Roll Number (e.g. CS202601)"
              value={newCampusId}
              onChange={(e) => setNewCampusId(e.target.value)}
              className="flex-1 w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
              required
            />
            <input
              type="text"
              placeholder="Full Name"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              className="flex-1 w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
              required
            />
            <button
              type="submit"
              disabled={whitelistLoading}
              className="w-full sm:w-auto px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {whitelistLoading ? 'Adding...' : 'Add to Directory'}
            </button>
          </form>

          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Campus ID</th>
                  <th className="px-4 py-2.5">Full Name</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {whitelist.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                      No authorised student IDs recorded yet.
                    </td>
                  </tr>
                ) : (
                  whitelist.map((w) => (
                    <tr key={w.campus_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{w.campus_id}</td>
                      <td className="px-4 py-2.5 text-slate-700">{w.full_name}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            setWhitelistLoading(true);
                            try {
                              const res = await api.removeWhitelistEntry(w.campus_id);
                              setWhitelist(Array.isArray(res?.whitelist) ? res.whitelist : []);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Failed to remove whitelist entry.');
                            } finally {
                              setWhitelistLoading(false);
                            }
                          }}
                          className="text-red-600 hover:text-red-800 font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </div>
  );
}
