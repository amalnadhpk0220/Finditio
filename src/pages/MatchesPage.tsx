import { useState } from 'react';
import { ArrowRight, MapPin, RefreshCw, Search } from 'lucide-react';
import { ItemImage } from '../components/ItemImage';
import { MagneticButton } from '@/components/ui/motion-footer';
import type { EnrichedMatch } from '../types';

interface MatchesPageProps {
  matches: EnrichedMatch[];
  onSelectMatch: (matchId: string) => void;
  onScanMatches: () => Promise<void>;
}

export function MatchesPage({ matches, onSelectMatch, onScanMatches }: MatchesPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'claim_submitted' | 'recovered'>('all');
  const [query, setQuery] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const filtered = matches.filter((m) => {
    if (statusFilter !== 'all' && m.status !== statusFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      const hay = `${m.lost_report.item_name} ${m.found_report.item_name} ${m.lost_report.location} ${m.found_report.location}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });

  const handleScan = async () => {
    setScanning(true);
    setScanError(null);
    try {
      await onScanMatches();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to run match scan.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="footer-glass-pill rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] uppercase text-cyan-400">
            Matching Detective Engine
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold footer-text-glow mt-1">
            Potential Matches
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Candidate lost and found pairs scored across attributes (35%), description (30%), location (20%), and time
            (15%).
          </p>
        </div>
        <MagneticButton
          type="button"
          disabled={scanning}
          onClick={handleScan}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-full transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning Reports...' : 'Scan All Reports'}
        </MagneticButton>
      </div>

      {scanError && (
        <div role="alert" className="p-4 rounded-2xl bg-red-950/70 border border-red-700/60 text-sm text-red-200">
          {scanError}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter matches by status"
          className="flex items-center gap-1 p-1 rounded-full bg-slate-900/90 border border-slate-800 w-fit overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'claim_submitted', label: 'Claimed' },
              { id: 'recovered', label: 'Recovered' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={statusFilter === tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="matches-search" className="sr-only">
            Filter matches by item or building
          </label>
          <Search className="w-4 h-4 text-slate-300 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            id="matches-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by item or building..."
            className="w-full pl-10 pr-4 py-2 text-xs text-slate-100 placeholder:text-slate-400 bg-slate-900/80 border border-slate-700/80 rounded-full focus:outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div aria-live="polite" className="footer-glass-pill rounded-2xl p-10 text-center">
          <p className="text-sm font-semibold text-white">No matches match the selected filter.</p>
          <p className="text-xs text-slate-300 mt-1">
            Submit a lost and found report, or run a fresh scan to evaluate open pairs.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((match) => (
            <article key={match.id} className="footer-glass-pill rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono tabular-nums text-sm font-bold text-cyan-300">
                    {Math.round(match.score)}% Similarity
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize font-medium text-slate-200">{match.status.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{match.questions.length} verification questions ready</span>
                </div>
                <MagneticButton
                  type="button"
                  onClick={() => onSelectMatch(match.id)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-full transition-colors whitespace-nowrap shrink-0"
                >
                  Inspect &amp; Claim
                  <ArrowRight className="w-3.5 h-3.5" />
                </MagneticButton>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-24 h-20 rounded-xl overflow-hidden border border-slate-700/80 shrink-0 bg-slate-900">
                    <ItemImage
                      src={match.lost_report.image_path}
                      alt={match.lost_report.item_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-300 uppercase tracking-wide">Lost Report</p>
                    <h2 className="text-base font-display font-semibold text-white truncate">
                      {match.lost_report.item_name}
                    </h2>
                    <p className="text-xs text-slate-300 mt-1 line-clamp-2">{match.lost_report.description}</p>
                    <p className="text-xs text-slate-300 mt-1.5 flex flex-wrap items-center gap-1.5">
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(match.lost_report.location)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
                      >
                        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {match.lost_report.location}
                      </a>
                      <span aria-hidden="true">·</span>
                      <span>{match.lost_report.reporter_name}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-24 h-20 rounded-xl overflow-hidden border border-slate-700/80 shrink-0 bg-slate-900">
                    <ItemImage
                      src={match.found_report.image_path}
                      alt={match.found_report.item_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-cyan-400 uppercase tracking-wide">Found Report</p>
                    <h2 className="text-base font-display font-semibold text-white truncate">
                      {match.found_report.item_name}
                    </h2>
                    <p className="text-xs text-slate-300 mt-1 line-clamp-2">{match.found_report.description}</p>
                    <p className="text-xs text-slate-300 mt-1.5 flex flex-wrap items-center gap-1.5">
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(match.found_report.location)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
                      >
                        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {match.found_report.location}
                      </a>
                      <span aria-hidden="true">·</span>
                      <span>{match.found_report.reporter_name}</span>
                    </p>
                  </div>
                </div>
              </div>

              <p className="mt-4 pt-4 border-t border-slate-800/80 text-sm text-slate-300 leading-relaxed">
                {match.explanation}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
