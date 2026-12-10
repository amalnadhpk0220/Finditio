import { ArrowRight, Camera, Search } from 'lucide-react';
import { ItemImage } from '../components/ItemImage';
import type { Screen } from '../components/TopNav';
import { CinematicFooter, MagneticButton } from '@/components/ui/motion-footer';
import type { EnrichedMatch, Report } from '../types';

interface LandingPageProps {
  reports: Report[];
  matches: EnrichedMatch[];
  onNavigate: (screen: Screen) => void;
  onSelectMatch: (matchId: string) => void;
}

export function LandingPage({ reports, matches, onNavigate, onSelectMatch }: LandingPageProps) {
  const recoveredCount = reports.filter((r) => r.status === 'recovered').length;
  const topMatch = matches[0];

  return (
    <div className="relative w-full cinematic-surface overflow-x-hidden">
      {/* Main Content sitting above the Curtain-Reveal CinematicFooter */}
      <div className="relative z-10 bg-[#060B16] border-b border-slate-800/80 rounded-b-3xl shadow-2xl overflow-hidden">
        {/* Ambient Grid + Aurora */}
        <div className="footer-aurora absolute left-1/2 top-0 h-[55vh] w-[85vw] -translate-x-1/2 -translate-y-1/4 rounded-[50%] blur-[90px] pointer-events-none z-0" />
        <div className="footer-bg-grid absolute inset-0 pointer-events-none z-0" />

        {/* Hero Section */}
        <section aria-labelledby="hero-heading" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-[0.2em] uppercase text-cyan-400 mb-3">
                Campus &amp; Public Space Recovery Platform
              </p>
              <h1
                id="hero-heading"
                className="font-display font-extrabold footer-text-glow tracking-tight leading-[1.08] max-w-xl"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.75rem)', textWrap: 'balance' }}
              >
                Reconnect lost belongings with verified owners.
              </h1>
              <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-xl">
                Upload a photograph of a lost or found item. Four coordinated AI agents extract visual attributes,
                score candidate pairs across campus, protect confidential finder details during questioning, and route
                final recovery approval to authorised staff.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <MagneticButton
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-full transition-colors whitespace-nowrap shrink-0 shadow-lg shadow-cyan-500/20"
                >
                  Enter Campus Hub
                  <ArrowRight className="w-4 h-4" />
                </MagneticButton>
                <MagneticButton
                  type="button"
                  onClick={() => onNavigate('matches')}
                  className="footer-glass-pill inline-flex items-center px-6 py-3.5 text-sm font-semibold text-slate-100 rounded-full whitespace-nowrap shrink-0"
                >
                  Browse Potential Matches
                </MagneticButton>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-700/70 bg-slate-900/90 shadow-2xl relative">
                <ItemImage
                  src="/src/assets/images/hero_campus_hub_1796901737414.jpg"
                  alt="University student union atrium and campus lost and found service desk"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060B16]/75 via-transparent to-transparent pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Full-width 4-column Multi-Agent Strip */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="footer-glass-pill rounded-2xl p-6">
              <p className="text-xs font-mono tabular-nums text-cyan-400 font-semibold">01. Image Detective</p>
              <h2 className="mt-2 text-base font-display font-semibold text-white">Gemini Vision Analysis</h2>
              <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                Extracts object category, dominant colours, material, condition, and visible markings into structured
                JSON.
              </p>
            </div>

            <div className="footer-glass-pill rounded-2xl p-6">
              <p className="text-xs font-mono tabular-nums text-cyan-400 font-semibold">02. Matching Detective</p>
              <h2 className="mt-2 text-base font-display font-semibold text-white">Weighted Scoring Engine</h2>
              <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                Deterministic scoring across attributes (35%), descriptions (30%), location (20%), and time proximity
                (15%).
              </p>
            </div>

            <div className="footer-glass-pill rounded-2xl p-6">
              <p className="text-xs font-mono tabular-nums text-cyan-400 font-semibold">03. Verification Detective</p>
              <h2 className="mt-2 text-base font-display font-semibold text-white">Non-Leaking Questions</h2>
              <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                Generates ownership questions from confidential finder notes while guarding secret keywords from
                disclosure.
              </p>
            </div>

            <div className="footer-glass-pill rounded-2xl p-6">
              <p className="text-xs font-mono tabular-nums text-cyan-400 font-semibold">04. Notification Detective</p>
              <h2 className="mt-2 text-base font-display font-semibold text-white">Admin-Confirmed Recovery</h2>
              <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                Alerts reporters on high-confidence matches and records human-authorised recovery confirmations.
              </p>
            </div>
          </div>
        </section>

        {/* Active Campus Feed & Featured Match */}
        <section aria-labelledby="live-feed-heading" className="relative z-10 border-t border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
              <div>
                <h2 id="live-feed-heading" className="text-2xl sm:text-3xl font-display font-bold footer-text-glow">
                  Live Campus Feed
                </h2>
                <p className="text-sm text-slate-300 mt-1 tabular-nums">
                  {reports.length} active reports · {matches.length} candidate match pairs · {recoveredCount} confirmed
                  recoveries
                </p>
              </div>
              {topMatch && (
                <MagneticButton
                  type="button"
                  onClick={() => onSelectMatch(topMatch.id)}
                  className="footer-glass-pill inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-cyan-300 whitespace-nowrap shrink-0"
                >
                  Inspect Top Match ({Math.round(topMatch.score)}%)
                  <ArrowRight className="w-3.5 h-3.5" />
                </MagneticButton>
              )}
            </div>

            {reports.length === 0 ? (
              <div aria-live="polite" className="mt-8 p-10 rounded-2xl footer-glass-pill text-center">
                <p className="text-base font-semibold text-white">No lost or found reports have been submitted yet.</p>
                <p className="text-sm text-slate-300 mt-1.5 max-w-lg mx-auto">
                  Submit a real report with an item photograph to trigger Gemini Vision analysis and live Supabase
                  matching.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
                  <MagneticButton
                    type="button"
                    onClick={() => onNavigate('report-lost')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-xs font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-full"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Report Lost Item
                  </MagneticButton>
                  <MagneticButton
                    type="button"
                    onClick={() => onNavigate('report-found')}
                    className="footer-glass-pill inline-flex items-center gap-2 px-6 py-3 text-xs font-semibold text-slate-100 rounded-full"
                  >
                    <Camera className="w-3.5 h-3.5 text-cyan-400" />
                    Report Found Item
                  </MagneticButton>
                </div>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {reports.slice(0, 4).map((report) => (
                  <article
                    key={report.id}
                    className="footer-glass-pill rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-slate-900 overflow-hidden">
                      <ItemImage
                        src={report.image_path}
                        alt={report.item_name}
                        className="w-full h-full object-cover"
                        fallbackLabel={report.item_name}
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <div className="text-xs text-slate-300 flex items-center gap-1.5">
                        <span className="font-semibold text-cyan-300 uppercase tracking-wide">{report.type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{report.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{report.status}</span>
                      </div>
                      <h3 className="mt-1.5 text-base font-display font-semibold text-white truncate">
                        {report.item_name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-300 line-clamp-2 flex-1">{report.description}</p>
                      <p className="mt-3 pt-3 border-t border-slate-800/80 text-xs text-slate-300 truncate">
                        {report.location}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Curtain-Reveal Motion Footer */}
      <CinematicFooter onNavigate={onNavigate} />
    </div>
  );
}
