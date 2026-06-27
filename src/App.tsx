import { useState } from 'react';
import LandingPage, { AnalysisResults } from './components/LandingPage';
import ResultsPage from './components/ResultsPage';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';

export interface UserInfo {
  firstName: string;
  lastName: string;
  email: string;
}

function App() {
  const path = window.location.pathname;

  const [analysisResults, setAnalysisResults] = useState<AnalysisResults | null>(null);
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null);
  const [view, setView] = useState<'results' | 'dashboard'>('results');
  const [isReturningUser, setIsReturningUser] = useState<boolean>(() => {
    return localStorage.getItem('kb_returning_user') === 'true';
  });

  if (path === '/reset-password') {
    return <ResetPassword />;
  }

  const handleAnalysisComplete = (results: AnalysisResults, user: { firstName: string; lastName: string; email: string; password: string }) => {
    setAnalysisResults(results);
    setCurrentUser({ firstName: user.firstName, lastName: user.lastName, email: user.email });
    setView('results');
    localStorage.setItem('kb_returning_user', 'true');
    localStorage.setItem('kb_user_email', user.email);
    localStorage.setItem('kb_user_name', `${user.firstName} ${user.lastName}`);
    setIsReturningUser(true);
  };

  const handleSignOut = () => {
    setAnalysisResults(null);
    setCurrentUser(null);
    setView('results');
  };

  const handleUploadNew = () => {
    setAnalysisResults(null);
    setView('results');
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
      setAnalysisResults(data.analysis_data as AnalysisResults);
      setCurrentUser({
        firstName: data.first_name || '',
        lastName: data.last_name || '',
        email: data.email || email,
      });
      setView('results');
      localStorage.setItem('kb_user_email', data.email || email);
      localStorage.setItem('kb_user_name', `${data.first_name || ''} ${data.last_name || ''}`.trim());
      localStorage.setItem('kb_returning_user', 'true');
      setIsReturningUser(true);
      return { success: true };
    } catch {
      return { success: false, error: 'Something went wrong. Please try again.' };
    }
  };

  if (analysisResults && currentUser) {
    if (view === 'dashboard') {
      return (
        <Dashboard
          user={currentUser}
          currentResults={analysisResults}
          onBack={() => setView('results')}
          onUploadNew={handleUploadNew}
        />
      );
    }
    return (
      <ResultsPage
        results={analysisResults}
        user={currentUser}
        onSignOut={handleSignOut}
        onViewDashboard={() => setView('dashboard')}
        onUploadNew={handleUploadNew}
      />
    );
  }

  return (
    <LandingPage
      onAnalysisComplete={handleAnalysisComplete}
      isReturningUser={isReturningUser}
      onSignIn={handleSignIn}
    />
  );
}

export default App;
