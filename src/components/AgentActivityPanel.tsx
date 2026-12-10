import { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Eye, GitCompare, ShieldCheck, Bell } from 'lucide-react';
import type { AgentActivityEvent, AgentName } from '../types';

interface AgentActivityPanelProps {
  events: AgentActivityEvent[];
  geminiConfigured: boolean;
}

function agentIcon(agent: AgentName) {
  switch (agent) {
    case 'Image Detective':
      return Eye;
    case 'Matching Detective':
      return GitCompare;
    case 'Verification Detective':
      return ShieldCheck;
    case 'Notification Detective':
      return Bell;
    default:
      return Cpu;
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function AgentActivityPanel({ events, geminiConfigured }: AgentActivityPanelProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <aside aria-label="AI Agent Activity" className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
      <div className="px-4 py-3.5 flex items-center justify-between gap-3 border-b border-slate-800">
        <div>
          <h2 className="text-sm font-display font-semibold text-white">AI Agent Activity</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            {geminiConfigured ? 'Gemini Vision + Orchestrator active' : 'Deterministic mode (AI key not set on server)'}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="agent-activity-feed"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {expanded ? 'Collapse' : 'Expand'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div
          id="agent-activity-feed"
          aria-live="polite"
          className="divide-y divide-slate-800/90 max-h-[420px] overflow-y-auto"
        >
          {events.length === 0 ? (
            <p className="p-4 text-xs text-slate-300">No agent events recorded yet.</p>
          ) : (
            events.slice(0, 10).map((evt) => {
              const Icon = agentIcon(evt.agent);
              return (
                <div key={evt.id} className="px-4 py-3 flex items-start gap-3">
                  <div className="mt-0.5 p-1.5 rounded-md bg-slate-800 text-cyan-400 shrink-0" aria-hidden="true">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-cyan-300 truncate">{evt.agent}</span>
                      <span className="font-mono tabular-nums text-slate-300 shrink-0">
                        {formatTime(evt.created_at)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-100 mt-0.5">{evt.action}</p>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{evt.detail}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
