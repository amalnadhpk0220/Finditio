import { useCallback, useEffect, useState } from 'react';
import { AgentActivityPanel } from './components/AgentActivityPanel';
import { TopNav, type Screen } from './components/TopNav';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { MatchDetailPage } from './pages/MatchDetailPage';
import { MatchesPage } from './pages/MatchesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ReportFormPage } from './pages/ReportFormPage';
import { api } from './services/api';
import type { AgentActivityEvent, EnrichedMatch, Notification, Profile, Report } from './types';

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [user, setUser] = useState<Profile | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [matches, setMatches] = useState<EnrichedMatch[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [agentEvents, setAgentEvents] = useState<AgentActivityEvent[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const refreshAll = useCallback(async (activeUser: Profile | null) => {
    const [healthRes, reportsRes, matchesRes, activityRes] = await Promise.allSettled([
      api.getHealth(),
      api.getReports(),
      api.getMatches(),
      api.getAgentActivity(),
    ]);

    if (healthRes.status === 'fulfilled') {
      setGeminiConfigured(Boolean(healthRes.value?.ai?.gemini_key_set));
    }
    if (reportsRes.status === 'fulfilled') {
      setReports(Array.isArray(reportsRes.value?.reports) ? reportsRes.value.reports : []);
    }
    if (matchesRes.status === 'fulfilled') {
      setMatches(Array.isArray(matchesRes.value?.matches) ? matchesRes.value.matches : []);
    }
    if (activityRes.status === 'fulfilled') {
      setAgentEvents(Array.isArray(activityRes.value?.events) ? activityRes.value.events : []);
    }

    if (activeUser) {
      try {
        const notifRes = await api.getNotifications();
        setNotifications(Array.isArray(notifRes?.notifications) ? notifRes.notifications : []);
      } catch {
        // Keep existing notifications if refresh fails transiently
      }
    } else {
      setNotifications([]);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const hydrateSession = async () => {
      try {
        const session = await api.getSession();
        if (!mounted) return;
        const activeUser = session.authenticated && session.profile ? session.profile : null;
        setUser(activeUser);
        await refreshAll(activeUser);
      } catch {
        if (mounted) {
          setUser(null);
          await refreshAll(null);
        }
      }
    };

    void hydrateSession();

    return () => {
      mounted = false;
    };
  }, [refreshAll]);

  const handleAuthenticated = async (profile: Profile) => {
    setUser(profile);
    await refreshAll(profile);
    setScreen(profile.role === 'admin' ? 'admin' : 'dashboard');
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    setNotifications([]);
    setScreen('auth');
  };

  const handleSelectMatch = (matchId: string) => {
    setSelectedMatchId(matchId);
    setScreen('match-detail');
  };

  const handleScanMatches = async () => {
    await api.scanMatches();
    await refreshAll(user);
  };

  const handleNavigate = (nextScreen: Screen) => {
    if (nextScreen === 'admin-auth' && user?.role === 'admin') {
      setScreen('admin');
      return;
    }
    setScreen(nextScreen);
  };

  const safeReports = Array.isArray(reports) ? reports : [];
  const safeMatches = Array.isArray(matches) ? matches : [];
  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  const safeAgentEvents = Array.isArray(agentEvents) ? agentEvents : [];

  const unreadCount = safeNotifications.filter((n) => !n.is_read).length;
  const selectedMatch = safeMatches.find((m) => m.id === selectedMatchId) ?? safeMatches[0] ?? null;

  const isLanding = screen === 'landing';
  const isAuthView = screen === 'auth' || screen === 'admin-auth' || (screen === 'dashboard' && !user);
  const isCinematicWorkspace =
    screen === 'matches' || screen === 'match-detail' || screen === 'report-lost' || screen === 'report-found';
  const isDarkTheme = isLanding || isAuthView || isCinematicWorkspace;

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isDarkTheme ? 'cinematic-surface text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-cyan-400 focus:text-slate-950 focus:font-bold focus:text-xs"
      >
        Skip to main content
      </a>

      <TopNav
        currentScreen={screen}
        user={user}
        unreadCount={unreadCount}
        darkTheme={isDarkTheme}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      />

      {isLanding ? (
        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          <LandingPage
            reports={safeReports}
            matches={safeMatches}
            onNavigate={handleNavigate}
            onSelectMatch={handleSelectMatch}
          />
        </main>
      ) : isAuthView ? (
        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          <AuthPage
            initialMode={screen === 'admin-auth' ? 'admin' : 'login'}
            onAuthenticated={handleAuthenticated}
          />
        </main>
      ) : (
        <div className="relative flex-1 overflow-x-hidden">
          {isCinematicWorkspace && (
            <>
              <div className="footer-aurora fixed left-1/2 top-1/3 h-[60vh] w-[80vw] -translate-x-1/2 -translate-y-1/2 rounded-[50%] blur-[90px] pointer-events-none z-0" />
              <div className="footer-bg-grid fixed inset-0 pointer-events-none z-0" />
            </>
          )}
          <main id="main-content" tabIndex={-1} className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 focus:outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 min-w-0">
                {screen === 'dashboard' && user && (
                  <DashboardPage
                    user={user}
                    reports={safeReports}
                    matches={safeMatches}
                    notifications={safeNotifications}
                    onNavigate={setScreen}
                    onSelectMatch={handleSelectMatch}
                    onScanMatches={handleScanMatches}
                  />
                )}
                {screen === 'report-lost' && (
                  <ReportFormPage
                    key="lost"
                    type="lost"
                    user={user}
                    onNavigate={setScreen}
                    onReportCreated={() => refreshAll(user)}
                  />
                )}
                {screen === 'report-found' && (
                  <ReportFormPage
                    key="found"
                    type="found"
                    user={user}
                    onNavigate={setScreen}
                    onReportCreated={() => refreshAll(user)}
                  />
                )}
                {screen === 'matches' && (
                  <MatchesPage
                    matches={safeMatches}
                    onSelectMatch={handleSelectMatch}
                    onScanMatches={handleScanMatches}
                  />
                )}
                {screen === 'match-detail' && (
                  <MatchDetailPage
                    match={selectedMatch}
                    user={user}
                    onBack={() => setScreen('matches')}
                    onNavigate={setScreen}
                    onClaimSubmitted={() => refreshAll(user)}
                  />
                )}
                {screen === 'notifications' && (
                  <NotificationsPage
                    notifications={safeNotifications}
                    onRefresh={() => refreshAll(user)}
                    onSelectMatch={handleSelectMatch}
                  />
                )}
                {screen === 'admin' && (
                  <AdminDashboardPage
                    user={user}
                    onNavigate={setScreen}
                    onActionComplete={() => refreshAll(user)}
                  />
                )}
              </div>

              <div className="lg:col-span-4 lg:sticky lg:top-24">
                <AgentActivityPanel events={safeAgentEvents} geminiConfigured={geminiConfigured} />
              </div>
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
