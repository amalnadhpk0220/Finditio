import { useEffect, useState } from 'react';
import { CheckCircle2, Lock, RefreshCw, Shield, XCircle } from 'lucide-react';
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
      setClaims(data.claims);
      setReports(data.reports);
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
          onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
          className="mt-5 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          {user ? 'Return to Dashboard' : 'Sign In'}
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
            const isPending = claim.status === 'pending' || claim.status === 'pending_review';
            const consistencyLabel =
              claim.ai_review.consistent === true
                ? 'AI Advice: Consistent'
                : claim.ai_review.consistent === false
                  ? 'AI Advice: Contradictions Flagged'
                  : 'AI Advice: Needs Manual Check';

            return (
              <section
                key={claim.id}
                aria-labelledby={`claim-heading-${claim.id}`}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">{claim.id.slice(0, 8)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-semibold text-cyan-800">
                        {claim.status.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{consistencyLabel}</span>
                    </div>
                    <h2 id={`claim-heading-${claim.id}`} className="text-lg font-display font-bold text-slate-900 mt-1">
                      Claimant: {claim.claimant_name}
                      {claim.claimant_email ? ` (${claim.claimant_email})` : ''}
                    </h2>
                  </div>

                  {claim.match && (
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-14 h-11 rounded-md overflow-hidden border border-slate-200">
                        <ItemImage
                          src={claim.match.found_report.image_path}
                          alt={claim.match.found_report.item_name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-xs">
                        <p className="font-semibold text-slate-900">{claim.match.found_report.item_name}</p>
                        <p className="font-mono tabular-nums text-cyan-800">
                          {Math.round(claim.match.score)}% match
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Confidential Secret vs Claimant Q&A */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 space-y-4">
                    <div className="p-4 rounded-xl bg-slate-900 text-slate-100">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300 mb-2">
                        <Lock className="w-3.5 h-3.5" />
                        Confidential Finder Record (Admin Only)
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed">
                        {claim.secret_details || 'No confidential details recorded by finder.'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                      <p className="font-semibold text-slate-900">Verification Detective Advisory</p>
                      <p className="text-slate-700 leading-relaxed">{claim.ai_review.summary}</p>
                      {claim.ai_review.flags.length > 0 && (
                        <ul className="pt-2 border-t border-slate-200 space-y-1 text-amber-800">
                          {claim.ai_review.flags.map((flag) => (
                            <li key={flag}>• {flag}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Claimant Responses
                    </h3>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {(claim.questions.length ? claim.questions : claim.answers.map((_, i) => `Answer ${i + 1}`)).map(
                        (q, idx) => (
                          <div key={`${q}-${idx}`} className="p-4 bg-white">
                            <p className="text-xs font-semibold text-slate-600">
                              {idx + 1}. {q}
                            </p>
                            <p className="text-sm font-medium text-slate-900 mt-1">{claim.answers[idx] || '—'}</p>
                          </div>
                        ),
                      )}
                    </div>

                    {isPending ? (
                      <div className="pt-3 space-y-3">
                        <label htmlFor={`admin-note-${claim.id}`} className="block text-xs font-semibold text-slate-700">
                          Verification Note (Optional)
                        </label>
                        <input
                          id={`admin-note-${claim.id}`}
                          type="text"
                          value={notes[claim.id] ?? ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))}
                          placeholder="Optional verification note (e.g. checked student ID at desk)..."
                          className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-cyan-700"
                        />
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleDecision(claim.id, 'approve')}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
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
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
