import type { AnalysisResults } from './components/LandingPage';
import { Suspense, lazy, useState, useEffect } from 'react';
import { syncGlossaryFromServer } from './lib/glossarySync';
import { PrivacyControls, PrivacyLinks } from './privacy/PrivacyControls';
import PrivacyCenter from './pages/PrivacyCenter';
import { useSimulationStore } from './store/simulationStore';
import { invalidateRecoveryTimeline } from './lib/recoveryTimeline';

const Landing3D = lazy(() => import('./pages/Landing3D'));

// Everything below is only needed once a report exists or a specific
// secondary route is hit — none of it should sit on the critical path for
// the very first paint of the landing page. LandingPage in particular pulls
// in pdfjs-dist/tesseract.js (PDF/OCR extraction) transitively, and Dashboard
// pulls in recharts; neither belongs in the landing page's initial bundle.
const LandingPage = lazy(() => import('./components/LandingPage'));
const ResultsPage = lazy(() => import('./components/ResultsPage'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));

const AdminJargonGaps = lazy(() => import('./pages/AdminJargonGaps'));
const NotFound = lazy(() => import('./pages/NotFound'));

/** The public marketing page. "/" is the one indexable URL; the other two are
 *  aliases kept for existing links. In production server/index.ts answers them
 *  with a permanent redirect, so they only reach the client router in dev —
 *  where the URL is rewritten below to keep the two environments in step. */
const CANONICAL_LANDING = '/';
const LANDING_ALIASES = new Set(['/welcome', '/experience']);
const LANDING_ROUTES = new Set([CANONICAL_LANDING, ...LANDING_ALIASES]);
/** The previous landing page, still reachable at one explicit URL rather than
 *  at every mistyped path. Anything not listed here or above is a 404 —
 *  server/index.ts serves the same set with a real 404 status. */
const LEGACY_LANDING_ROUTE = '/classic';

export interface UserInfo {
  firstName: string;
  lastName: string;
  email: string;
  /** The language chosen at signup — report content is generated in it, and
   *  it also drives read-aloud voice and "Ask a question" answer language. */
  language?: string;
}

const PRIVACY_ROUTES = new Set(['/privacy', '/cookie-policy', '/data-rights', '/grievance-officer', '/children-policy']);

function AppContent() {
  // Canonicalised the same way server/index.ts does it, so "/welcome/" resolves
  // to the same route here as it does there. In production the server redirects
  // those URLs anyway; this keeps dev from diverging.
  const rawPath = window.location.pathname;
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') || '/' : rawPath;

  const [analysisResults, setAnalysisResults] = useState<AnalysisResults | null>(null);
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null);
  const [view, setView] = useState<'results' | 'dashboard'>('results');
  const [isReturningUser, setIsReturningUser] = useState<boolean>(() => {
    return sessionStorage.getItem('kb_returning_user') === 'true';
  });
  // Monotonically increasing counter — bumped on every new analysis so ResultsPage
  // can reliably re-fetch the previous report even when findings look identical.
  const [uploadVersion, setUploadVersion] = useState(0);

  // Pull in any glossary terms a reviewer promoted from the admin page after
  // this JS bundle was built (see src/lib/glossarySync.ts). Runs once for
  // every visitor — not just the admin page — so a patient's own findings
  // pick up a newly-defined term's tooltip without waiting for a redeploy.
  useEffect(() => {
    syncGlossaryFromServer();
  }, []);

  // Show the canonical URL for an alias the dev server handed straight to the
  // client, so a copied link is the one that gets indexed and shared.
  useEffect(() => {
    if (!LANDING_ALIASES.has(path)) return;
    const { search, hash } = window.location;
    window.history.replaceState(null, '', `${CANONICAL_LANDING}${search}${hash}`);
  }, [path]);

  const handleAnalysisComplete = (results: AnalysisResults, user: { firstName: string; lastName: string; email: string; language?: string; password: string }) => {
    setAnalysisResults(results);
    setCurrentUser({ firstName: user.firstName, lastName: user.lastName, email: user.email, language: user.language });
    setView('results');
    setUploadVersion(v => v + 1);
    sessionStorage.setItem('kb_returning_user', 'true');
    sessionStorage.setItem('kb_user_email', user.email);
    sessionStorage.setItem('kb_user_name', `${user.firstName} ${user.lastName}`);
    setIsReturningUser(true);
  };

  const handleSignOut = () => {
    fetch('/api/auth/signout', { method: 'POST' }).catch(() => {});
    window.dispatchEvent(new Event('kb:clear-private-data'));
    setAnalysisResults(null);
    setCurrentUser(null);
    setView('results');
  };

  const handleUploadNew = () => {
    setAnalysisResults(null);
    setView('results');
  };

  const handleNewAnalysisComplete = (results: AnalysisResults) => {
    // Every replacement-report entry point comes through here. Invalidating
    // inside one upload screen would leave older advice visible from another.
    if (currentUser?.email) invalidateRecoveryTimeline(currentUser.email);
    setAnalysisResults(results);
    setView('results');
    setUploadVersion(v => v + 1);
  };

  const handleSignIn = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const response = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { success: false, error: data.error || 'Invalid email or password.' };
      }
      const analysis = data.analysis_data as AnalysisResults | undefined;
      if (!analysis || !Array.isArray(analysis.findings)) {
        return {
          success: false,
          error: 'Your account was verified, but we could not load a completed report. Please try again.'
        };
      }
      setAnalysisResults(analysis);
      setCurrentUser({
        firstName: data.first_name || '',
        lastName: data.last_name || '',
        email: data.email || email,
      });
      setView('results');
      setUploadVersion(v => v + 1);
      sessionStorage.setItem('kb_user_email', data.email || email);
      sessionStorage.setItem('kb_user_name', `${data.first_name || ''} ${data.last_name || ''}`.trim());
      sessionStorage.setItem('kb_returning_user', 'true');
      setIsReturningUser(true);
      return { success: true };
    } catch {
      return { success: false, error: 'Something went wrong. Please try again.' };
    }
  };

  if (PRIVACY_ROUTES.has(path)) return <PrivacyCenter path={path} />;

  if (path === '/reset-password') {
    return (
      <Suspense fallback={null}>
        <ResetPassword />
      </Suspense>
    );
  }

  if (path === '/admin/jargon-gaps') {
    return (
      <Suspense fallback={null}>
        <AdminJargonGaps />
      </Suspense>
    );
  }
  // Report views are an in-page state of a known route, never a substitute
  // for an unknown URL. Otherwise a user with a loaded report can navigate
  // to a mistyped path and see a working page despite the server's 404.
  if (analysisResults && currentUser && (LANDING_ROUTES.has(path) || path === LEGACY_LANDING_ROUTE)) {
    if (view === 'dashboard') {
      return (
        <Suspense fallback={null}>
          <Dashboard
            user={currentUser}
            currentResults={analysisResults}
            onBack={() => setView('results')}
            onUploadNew={handleUploadNew}
            onNewAnalysisComplete={handleNewAnalysisComplete}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={null}>
        <ResultsPage
          results={analysisResults}
          user={currentUser}
          onSignOut={handleSignOut}
          onViewDashboard={() => setView('dashboard')}
          onUploadNew={handleUploadNew}
          onNewAnalysisComplete={handleNewAnalysisComplete}
          uploadVersion={uploadVersion}
        />
      </Suspense>
    );
  }

  if (LANDING_ROUTES.has(path)) {
    return (
      <Suspense fallback={null}>
        <Landing3D
          onAnalysisComplete={handleAnalysisComplete}
          isReturningUser={isReturningUser}
          onSignIn={handleSignIn}
        />
      </Suspense>
    );
  }

  if (path === LEGACY_LANDING_ROUTE) {
    return (
      <Suspense fallback={null}>
        <LandingPage
          onAnalysisComplete={handleAnalysisComplete}
          isReturningUser={isReturningUser}
          onSignIn={handleSignIn}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={null}>
      <NotFound />
    </Suspense>
  );
}

function App() {
  useEffect(() => {
    document.getElementById('prerendered-privacy')?.remove();
    // Remove pre-remediation, unscoped health-state persistence. Never hydrate
    // one patient's simulation into another patient's browser session.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('kb') && key !== 'kb_privacy_preferences_v1') localStorage.removeItem(key);
    }
    const clear = () => {
      useSimulationStore.getState().resetSimulation();
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('kb')) sessionStorage.removeItem(key);
    };
    window.addEventListener('kb:clear-private-data', clear);
    return () => window.removeEventListener('kb:clear-private-data', clear);
  }, []);
  return <><AppContent /><footer style={{ padding: '20px', background: '#f8fafc' }}><PrivacyLinks /></footer><PrivacyControls /></>;
}

export default App;
