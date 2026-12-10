import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import { ItemImage } from '../components/ItemImage';
import type { Screen } from '../components/TopNav';
import { MagneticButton } from '@/components/ui/motion-footer';
import { api } from '../services/api';
import type { EnrichedMatch, Profile } from '../types';

interface MatchDetailPageProps {
  match: EnrichedMatch | null;
  user: Profile | null;
  onBack: () => void;
  onNavigate: (screen: Screen) => void;
  onClaimSubmitted: () => Promise<void>;
}

function pct(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'N/A';
  return `${Math.round(val * 100)}%`;
}

export function MatchDetailPage({ match, user, onBack, onNavigate, onClaimSubmitted }: MatchDetailPageProps) {
  const [detailedMatch, setDetailedMatch] = useState<EnrichedMatch | null>(match);
  const [answers, setAnswers] = useState<string[]>(() => (match ? match.questions.map(() => '') : []));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  useEffect(() => {
    setDetailedMatch(match);
    setAnswers(match ? match.questions.map(() => '') : []);
    setError(null);
    setSubmittedNotice(false);

    if (match?.id) {
      let active = true;
      void api
        .getMatch(match.id)
        .then((res) => {
          if (active && res.match) {
            setDetailedMatch(res.match);
            setAnswers((prev) =>
              prev.length === res.match.questions.length ? prev : res.match.questions.map(() => ''),
            );
          }
        })
        .catch(() => {
          // Keep summary match if detail request fails
        });
      return () => {
        active = false;
      };
    }
  }, [match?.id]);

  const activeMatch = detailedMatch ?? match;

  if (!activeMatch) {
    return (
      <div className="footer-glass-pill rounded-2xl p-10 text-center">
        <p className="text-sm text-slate-300">Select a candidate match to inspect its details.</p>
        <MagneticButton
          type="button"
          onClick={onBack}
          className="mt-4 px-5 py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 rounded-full"
        >
          Back to Matches
        </MagneticButton>
      </div>
    );
  }

  const isFinder = user?.id === activeMatch.found_report.user_id;
  const existingClaim = activeMatch.claim;
  const isClaimPending =
    existingClaim && (existingClaim.status === 'pending' || existingClaim.status === 'pending_review');

  const handleAnswerChange = (idx: number, value: string) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigate('auth');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.submitClaim({ match_id: activeMatch.id, answers });
      setSubmittedNotice(true);
      await onClaimSubmitted();
      const refreshed = await api.getMatch(activeMatch.id);
      setDetailedMatch(refreshed.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit ownership claim.');
    } finally {
      setSubmitting(false);
    }
  };

  const { breakdown } = activeMatch;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Potential Matches
      </button>

      {/* Header & Side-by-Side Comparison */}
      <div className="footer-glass-pill rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-cyan-400">Match Evaluation</p>
            <h1 className="text-2xl font-display font-bold footer-text-glow mt-1">
              {activeMatch.lost_report.item_name} ↔ {activeMatch.found_report.item_name}
            </h1>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-2xl font-display font-bold tabular-nums text-cyan-300">
              {Math.round(activeMatch.score)}% Similarity
            </p>
            <p className="text-xs text-slate-400 capitalize">Status: {activeMatch.status.replace('_', ' ')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Lost */}
          <div className="space-y-3">
            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-700/80 bg-slate-900">
              <ItemImage
                src={activeMatch.lost_report.image_path}
                alt={activeMatch.lost_report.item_name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-1.5">
              <span>Lost Report</span>
              <span aria-hidden="true">·</span>
              <span>{activeMatch.lost_report.reporter_name}</span>
              <span aria-hidden="true">·</span>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeMatch.lost_report.location)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                {activeMatch.lost_report.location}
              </a>
            </div>
            <h2 className="text-base font-display font-semibold text-white">{activeMatch.lost_report.item_name}</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{activeMatch.lost_report.description}</p>
            {activeMatch.lost_report.ai_attributes && (
              <p className="text-xs text-slate-300">
                AI Attributes: {activeMatch.lost_report.ai_attributes.category} ·{' '}
                {activeMatch.lost_report.ai_attributes.colors.join(', ')} ·{' '}
                {activeMatch.lost_report.ai_attributes.features.slice(0, 3).join(', ')}
              </p>
            )}
          </div>

          {/* Found */}
          <div className="space-y-3">
            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-700/80 bg-slate-900">
              <ItemImage
                src={activeMatch.found_report.image_path}
                alt={activeMatch.found_report.item_name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="text-xs text-cyan-300 font-medium flex flex-wrap items-center gap-1.5">
              <span>Found Report</span>
              <span aria-hidden="true">·</span>
              <span>{activeMatch.found_report.reporter_name}</span>
              <span aria-hidden="true">·</span>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeMatch.found_report.location)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                {activeMatch.found_report.location}
              </a>
            </div>
            <h2 className="text-base font-display font-semibold text-white">
              {activeMatch.found_report.item_name}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">{activeMatch.found_report.description}</p>
            {activeMatch.found_report.ai_attributes && (
              <p className="text-xs text-slate-300">
                AI Attributes: {activeMatch.found_report.ai_attributes.category} ·{' '}
                {activeMatch.found_report.ai_attributes.colors.join(', ')} ·{' '}
                {activeMatch.found_report.ai_attributes.features.slice(0, 3).join(', ')}
              </p>
            )}
          </div>
        </div>

        {/* Deterministic Breakdown */}
        <div className="pt-5 border-t border-slate-800/80">
          <h3 className="text-sm font-display font-semibold text-white">
            Matching Detective Breakdown &amp; Reasoning
          </h3>
          <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">{activeMatch.explanation}</p>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-800 border border-slate-800 rounded-xl overflow-hidden">
            <div className="bg-slate-950/70 p-3.5">
              <p className="text-xs text-slate-400">Attributes ({Math.round(breakdown.weights.attributes * 100)}%)</p>
              <p className="text-lg font-mono tabular-nums font-bold text-white mt-0.5">
                {pct(breakdown.attributes.score)}
              </p>
            </div>
            <div className="bg-slate-950/70 p-3.5">
              <p className="text-xs text-slate-400">Description ({Math.round(breakdown.weights.description * 100)}%)</p>
              <p className="text-lg font-mono tabular-nums font-bold text-white mt-0.5">
                {pct(breakdown.description.score)}
              </p>
            </div>
            <div className="bg-slate-950/70 p-3.5">
              <p className="text-xs text-slate-400">Location ({Math.round(breakdown.weights.location * 100)}%)</p>
              <p className="text-lg font-mono tabular-nums font-bold text-white mt-0.5">
                {pct(breakdown.location.score)}
              </p>
            </div>
            <div className="bg-slate-950/70 p-3.5">
              <p className="text-xs text-slate-400">Time ({Math.round(breakdown.weights.time * 100)}%)</p>
              <p className="text-lg font-mono tabular-nums font-bold text-white mt-0.5">
                {pct(breakdown.time.score)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Ownership Verification Section */}
      <div className="footer-glass-pill rounded-2xl p-6 sm:p-8">
        <h2 className="text-lg font-display font-bold text-white">Ownership Verification Claim</h2>
        <p className="text-sm text-slate-300 mt-1">
          Verification Detective prepared these questions from confidential details recorded by the finder. Final
          approval is made by an authorised campus admin.
        </p>

        {activeMatch.status === 'recovered' ? (
          <div className="mt-5 p-4 rounded-xl bg-emerald-950/60 border border-emerald-700/60 flex items-start gap-3 text-sm text-emerald-100">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Item Recovery Confirmed</p>
              <p className="text-xs text-emerald-200/80 mt-0.5">
                An authorised administrator has approved the ownership claim and recorded recovery for both reports.
              </p>
            </div>
          </div>
        ) : isClaimPending && existingClaim ? (
          <div className="mt-5 p-4 rounded-xl bg-cyan-950/50 border border-cyan-700/60 text-sm text-slate-100 space-y-2">
            <p className="font-semibold">
              Claim Submitted by {existingClaim.claimant_name} — Awaiting Admin Decision
            </p>
            <p className="text-xs text-slate-300">
              Verification Detective has evaluated the claimant responses and sent an advisory report to the Admin Desk.
            </p>
            {user?.role === 'admin' && (
              <MagneticButton
                type="button"
                onClick={() => onNavigate('admin')}
                className="mt-2 px-4 py-2 text-xs font-bold text-slate-950 bg-cyan-400 rounded-full"
              >
                Review in Admin Desk →
              </MagneticButton>
            )}
          </div>
        ) : isFinder ? (
          <div className="mt-5 p-4 rounded-xl bg-slate-900/80 border border-slate-700 flex items-start gap-3 text-sm text-slate-300">
            <ShieldAlert className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">You reported finding this item</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Only the item owner can submit verification answers to claim this item.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitClaim} className="mt-6 space-y-5">
            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-950/70 border border-red-700/60 text-sm text-red-200">
                {error}
              </div>
            )}
            {submittedNotice && (
              <div aria-live="polite" className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-700/60 text-sm text-emerald-200">
                Claim submitted! An authorised admin can now review your answers in the Admin Desk.
              </div>
            )}

            {activeMatch.questions.map((question, idx) => (
              <div key={question}>
                <label htmlFor={`q-${idx}`} className="block text-sm font-semibold text-slate-100 mb-1.5">
                  {idx + 1}. {question}
                </label>
                <input
                  id={`q-${idx}`}
                  type="text"
                  required
                  value={answers[idx] ?? ''}
                  onChange={(e) => handleAnswerChange(idx, e.target.value)}
                  placeholder="Enter your specific answer..."
                  className="w-full px-4 py-2.5 text-sm text-white placeholder:text-slate-400 bg-slate-950/70 border border-slate-700 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>
            ))}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-300">
                Similarity scores never prove ownership on their own; accurate confidential details are required.
              </p>
              {user ? (
                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-full transition-colors"
                >
                  {submitting ? 'Verifying & Submitting...' : 'Submit Ownership Claim'}
                </MagneticButton>
              ) : (
                <MagneticButton
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="px-6 py-2.5 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-full transition-colors"
                >
                  Sign In to Submit Claim
                </MagneticButton>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
