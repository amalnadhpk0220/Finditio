import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { Profile } from '../types';

export type Screen =
  | 'landing'
  | 'auth'
  | 'admin-auth'
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'matches'
  | 'match-detail'
  | 'notifications'
  | 'admin';

interface TopNavProps {
  currentScreen: Screen;
  user: Profile | null;
  unreadCount: number;
  darkTheme?: boolean;
  onNavigate: (screen: Screen) => void;
  onLogout: () => void;
}

export function TopNav({ currentScreen, user, unreadCount, darkTheme = false, onNavigate, onLogout }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const navLinks: Array<{ id: Screen; label: string }> = user
    ? [
        { id: 'dashboard', label: 'Dashboard' },
        { id: 'report-lost', label: 'Report Lost' },
        { id: 'report-found', label: 'Report Found' },
        { id: 'matches', label: 'Matches' },
        ...(user.role === 'admin'
          ? [{ id: 'admin' as Screen, label: 'Admin Desk' }]
          : [{ id: 'notifications' as Screen, label: unreadCount > 0 ? `Alerts (${unreadCount})` : 'Alerts' }]),
      ]
    : [
        { id: 'landing', label: 'Overview' },
        { id: 'matches', label: 'Matches' },
        { id: 'report-lost', label: 'Report Lost' },
        { id: 'report-found', label: 'Report Found' },
      ];

  const handleNav = (screen: Screen) => {
    setMobileOpen(false);
    onNavigate(screen);
  };

  return (
    <header
      className={
        darkTheme
          ? 'sticky top-0 z-30 bg-[#060B16]/85 backdrop-blur-md border-b border-slate-800/80 text-slate-100'
          : 'sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 text-slate-900'
      }
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => handleNav(user ? 'dashboard' : 'landing')}
          className={`text-base sm:text-lg font-display font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-500 ${
            darkTheme ? 'text-white' : 'text-slate-900'
          }`}
        >
          Lost &amp; Found Detective
        </button>

        {/* Zone 2: 4-5 single-line nav links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navLinks.map((link) => {
            const active = currentScreen === link.id;
            return (
              <button
                key={link.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNav(link.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  darkTheme
                    ? active
                      ? 'text-white border-cyan-400'
                      : 'text-slate-300 border-transparent hover:text-white hover:border-slate-600'
                    : active
                      ? 'text-slate-900 border-cyan-600'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              className={`hidden md:inline-flex items-center px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                darkTheme
                  ? 'text-slate-100 bg-slate-800/80 hover:bg-slate-700 border border-slate-700'
                  : 'text-slate-800 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className={`hidden md:inline-flex items-center px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                darkTheme
                  ? 'text-slate-950 bg-cyan-400 hover:bg-cyan-300'
                  : 'text-white bg-slate-900 hover:bg-slate-800'
              }`}
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className={`md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg cursor-pointer ${
              darkTheme ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label="Mobile navigation"
          className={`md:hidden border-t px-4 py-3 space-y-1 ${
            darkTheme ? 'border-slate-800 bg-[#060B16]' : 'border-slate-200 bg-white'
          }`}
        >
          {navLinks.map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => handleNav(link.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                darkTheme
                  ? currentScreen === link.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  : currentScreen === link.id
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {link.label}
            </button>
          ))}
          {user && user.role === 'admin' && (
            <button
              type="button"
              onClick={() => handleNav('notifications')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                darkTheme ? 'text-slate-300 hover:bg-slate-900' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Alerts {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
          )}
          <div className={`pt-2 border-t ${darkTheme ? 'border-slate-800' : 'border-slate-100'}`}>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
                className={`w-full px-4 py-2.5 text-sm font-semibold rounded-lg cursor-pointer ${
                  darkTheme ? 'text-slate-100 bg-slate-800' : 'text-slate-800 bg-slate-100'
                }`}
              >
                Sign Out ({user.full_name})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNav('auth')}
                className={`w-full px-4 py-2.5 text-sm font-semibold rounded-lg cursor-pointer ${
                  darkTheme ? 'text-slate-950 bg-cyan-400' : 'text-white bg-slate-900'
                }`}
              >
                Sign In
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
