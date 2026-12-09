import { useEffect, useState } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { PRIVACY_PREFERENCES_KEY, type PrivacyPreferences } from './client';
import './privacy.css';

type ConsentSubject = 'adult_self' | 'adult_other' | 'child';
type ConsentRequest = {
  resolve: () => void;
  reject: (error: Error) => void;
  required?: boolean;
};
type Profile = { id: number; displayName: string; approxAge: number | null };
type AccountState = 'unknown' | 'anonymous' | 'signed-in';

function readPreferences(): PrivacyPreferences | null {
  try {
    const raw = localStorage.getItem(PRIVACY_PREFERENCES_KEY);
    return raw ? JSON.parse(raw) as PrivacyPreferences : null;
  } catch {
    return null;
  }
}

function savePreferences(remember: boolean, decision: PrivacyPreferences['decision']) {
  try {
    const preferences: PrivacyPreferences = { remember, decision, updatedAt: new Date().toISOString() };
    localStorage.setItem(PRIVACY_PREFERENCES_KEY, JSON.stringify(preferences));
    if (!remember) localStorage.removeItem('narration_voice_gender');
    window.dispatchEvent(new CustomEvent('kb:privacy-preferences-changed', { detail: preferences }));
    return true;
  } catch {
    return false;
  }
}

export function PrivacyLinks({ className = '' }: { className?: string }) {
  return (
    <nav className={`kb-privacy-links ${className}`} aria-label="Privacy information">
      <a href="/privacy">Privacy notice</a>
      <a href="/cookie-policy">Cookie policy</a>
      <a href="/data-rights">Data rights</a>
      <a href="/grievance-officer">Grievance process</a>
      <a href="/children-policy">Children’s policy</a>
      <button type="button" className="kb-link-button" onClick={() => window.dispatchEvent(new Event('kb:open-privacy'))}>
        Cookie preferences
      </button>
    </nav>
  );
}

export function PrivacyControls() {
  const [banner, setBanner] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [remember, setRemember] = useState(false);
  const [preferenceError, setPreferenceError] = useState('');
  const [consent, setConsent] = useState<ConsentRequest | null>(null);
  const [accountState, setAccountState] = useState<AccountState>('unknown');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawMessage, setWithdrawMessage] = useState('');
  const [withdrawError, setWithdrawError] = useState('');
  const [subject, setSubject] = useState<ConsentSubject>('adult_self');
  const [profileId, setProfileId] = useState('');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [processing, setProcessing] = useState(false);
  const [adult, setAdult] = useState(false);
  const [authority, setAuthority] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [consentBusy, setConsentBusy] = useState(false);
  const preferenceDialogRef = useDialogFocus<HTMLDivElement>(preferencesOpen);
  const consentDialogRef = useDialogFocus<HTMLDivElement>(!!consent);

  useEffect(() => {
    const initialCheck = window.setTimeout(() => setBanner(!readPreferences()), 0);
    const checkAccount = () => {
      fetch('/api/privacy/me', { credentials: 'include' })
        .then(async response => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Unable to check account status.');
          setAccountState(data.authenticated ? 'signed-in' : 'anonymous');
        })
        .catch(() => setAccountState('unknown'));
    };
    checkAccount();
    const open = () => {
      const current = readPreferences();
      setRemember(current?.remember === true);
      setPreferenceError('');
      setWithdrawError('');
      setWithdrawMessage('');
      setPreferencesOpen(true);
    };
    const onConsent = (event: Event) => {
      const request = event as CustomEvent<ConsentRequest>;
      const resolve = request.detail?.resolve;
      const reject = request.detail?.reject;
      const required = typeof resolve === 'function' && typeof reject === 'function';
      // Browser requests must settle the caller's promise on both success
      // and cancellation. A plain event can still open the manual review.
      setConsent({
        resolve: required ? resolve : () => {},
        reject: required ? reject : () => {},
        required,
      });
      setPreferencesOpen(false);
      setSubject('adult_self');
      setProfileId('');
      setProcessing(false);
      setAdult(false);
      setAuthority(false);
      setConsentError('');
      setConsentBusy(false);
      fetch('/api/privacy/me', { credentials: 'include' })
        .then(async response => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Could not load owned profiles.');
          setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
        })
        .catch(error => setConsentError(error instanceof Error ? error.message : 'Could not load owned profiles.'));
    };
    window.addEventListener('kb:open-privacy', open);
    window.addEventListener('kb:request-processing-consent', onConsent);
    return () => {
      window.clearTimeout(initialCheck);
      window.removeEventListener('kb:open-privacy', open);
      window.removeEventListener('kb:request-processing-consent', onConsent);
    };
  }, []);

  const closeConsent = (error: Error) => {
    if (consent?.required) consent.reject(error);
    setConsent(null);
    setConsentBusy(false);
  };

  const submitConsent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!consent || !processing || !adult || !authority) return;
    if (subject === 'child' && !profiles.some(profile => String(profile.id) === profileId)) {
      setConsentError('Choose a child profile that belongs to this account.');
      return;
    }
    setConsentBusy(true);
    setConsentError('');
    try {
      const response = await fetch('/api/privacy/consent', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: '2026-10-17',
          processing: true,
          adult: true,
          authority: true,
          subject,
          ...(subject === 'child' ? { profileId: Number(profileId) } : {}),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Consent could not be recorded.');
      if (consent.required) consent.resolve();
      setConsent(null);
    } catch (error) {
      setConsentError(error instanceof Error ? error.message : 'Consent could not be recorded.');
      setConsentBusy(false);
    }
  };

  const choosePreferences = (decision: PrivacyPreferences['decision']) => {
    const saved = savePreferences(decision === 'accepted' ? true : decision === 'rejected' ? false : remember, decision);
    if (!saved) {
      setPreferenceError('Your browser could not save this choice. Check browser storage settings and try again. No analytics permission has been granted.');
      return;
    }
    setPreferenceError('');
    setBanner(false);
    setPreferencesOpen(false);
  };

  const reviewProcessingConsent = () => {
    setConsent({
      required: false,
      resolve: () => undefined,
      reject: () => undefined,
    });
    setSubject('adult_self');
    setProfileId('');
    setProcessing(false);
    setAdult(false);
    setAuthority(false);
    setConsentError('');
    fetch('/api/privacy/me', { credentials: 'include' })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not load owned profiles.');
        setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
      })
      .catch(error => setConsentError(error instanceof Error ? error.message : 'Could not load owned profiles.'));
  };

  const withdrawAnonymous = async () => {
    setWithdrawBusy(true);
    setWithdrawError('');
    setWithdrawMessage('');
    try {
      const response = await fetch('/api/privacy/withdraw-anonymous', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Anonymous withdrawal could not be completed.');
      window.dispatchEvent(new Event('kb:clear-private-data'));
      setWithdrawMessage('Processing consent withdrawn. The public pages remain available. No account or saved report was deleted.');
      setAccountState('anonymous');
    } catch (error) {
      setWithdrawError(error instanceof Error ? error.message : 'Anonymous withdrawal could not be completed.');
    } finally {
      setWithdrawBusy(false);
    }
  };

  return (
    <>
      {banner && (
        <aside className="kb-cookie-banner" aria-label="Cookie preferences">
          <div className="kb-cookie-copy">
            <strong>Essential session cookies only</strong>
            <p>We use a session cookie to keep your sign-in working. No advertising or tracking cookies have been added. Platform-injected analytics may be outside our control; we do not claim to control them.</p>
            <button type="button" className="kb-inline-link" onClick={() => setPreferencesOpen(true)}>Customise preferences</button>
          </div>
          <div className="kb-cookie-actions">
            <button type="button" className="kb-button kb-button-primary" onClick={() => choosePreferences('rejected')}>Reject All</button>
            <button type="button" className="kb-button kb-button-primary" onClick={() => choosePreferences('accepted')}>Accept All</button>
          </div>
        </aside>
      )}

      {preferencesOpen && (
        <div className="kb-modal-backdrop" role="presentation">
          <section className="kb-modal" role="dialog" aria-modal="true" aria-labelledby="kb-cookie-title" ref={preferenceDialogRef} tabIndex={-1}>
            <p className="kb-kicker">Your browser, your choice</p>
            <h2 id="kb-cookie-title">Cookie preferences</h2>
            <p>Essential session cookies keep account sign-in working. They last up to 7 days. We have not added analytics, advertising or tracking cookies; injected platform analytics may not be under our control.</p>
            <p>“Accept All” only enables optional preference remembering here. It does not grant analytics, advertising, or health-data processing permission.</p>
            <label className="kb-check-row kb-locked">
              <input type="checkbox" checked disabled aria-label="Essential session cookies are always active" />
              <span><b>Essential session</b><small>Required to keep an account session active.</small></span>
            </label>
            <label className="kb-check-row">
              <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />
              <span><b>Remember this preference</b><small>Optional and off by default. No analytics or advertising permission is included. Your choice itself is saved on this device so we can honour it.</small></span>
            </label>
            <div className="kb-notice-box">
              <b>Review or change health-processing consent</b>
              <p>Reconfirm the person and authority each time. Existing consent does not pre-check these boxes.</p>
              <button type="button" className="kb-button kb-button-secondary" onClick={reviewProcessingConsent}>Review processing subject and consent</button>
            </div>
            <div className="kb-notice-box">
              <b>Withdraw processing permission</b>
              {accountState === 'signed-in' ? (
                <p>For a signed-in account, use the password-confirmed withdrawal in <a href="/data-rights">Data rights</a>.</p>
              ) : accountState === 'anonymous' ? (
                <>
                  <p>This anonymous action is only for a browser session without a signed-in account. It stops processing and reminders; it does not delete saved reports.</p>
                  <button type="button" className="kb-button kb-button-secondary" disabled={withdrawBusy} onClick={() => void withdrawAnonymous()}>{withdrawBusy ? 'Withdrawing…' : 'Withdraw anonymous processing consent'}</button>
                </>
              ) : (
                <>
                  <p>We could not determine whether this browser has a signed-in account. Check again before attempting anonymous withdrawal.</p>
                  <button type="button" className="kb-button kb-button-secondary" onClick={() => {
                    fetch('/api/privacy/me', { credentials: 'include' })
                      .then(async response => {
                        const data = await response.json().catch(() => ({}));
                        if (!response.ok) throw new Error(data.error || 'Unable to check account status.');
                        setAccountState(data.authenticated ? 'signed-in' : 'anonymous');
                      })
                      .catch(() => setAccountState('unknown'));
                  }}>Check account status</button>
                </>
              )}
              {withdrawMessage && <p className="kb-message kb-success" role="status">{withdrawMessage}</p>}
              {withdrawError && <p className="kb-message kb-error" role="alert">{withdrawError}</p>}
            </div>
            {preferenceError && <p className="kb-message kb-error" role="alert">{preferenceError}</p>}
            <div className="kb-dialog-actions">
              <button className="kb-button kb-button-primary" type="button" onClick={() => choosePreferences('rejected')}>Reject All</button>
              <button className="kb-button kb-button-secondary" type="button" onClick={() => choosePreferences('custom')}>Save selection</button>
              <button className="kb-button kb-button-primary" type="button" onClick={() => choosePreferences('accepted')}>Accept All</button>
            </div>
            <button className="kb-link-button kb-modal-close" type="button" onClick={() => setPreferencesOpen(false)}>Close without changing</button>
          </section>
        </div>
      )}

      {consent && (
        <div className="kb-modal-backdrop" role="presentation">
          <section className="kb-modal kb-consent-modal" role="dialog" aria-modal="true" aria-labelledby="kb-consent-title" ref={consentDialogRef} tabIndex={-1}>
            <p className="kb-kicker">Explicit health-data permission</p>
            <h2 id="kb-consent-title">{consent.required ? 'Before a report is processed' : 'Review processing subject and consent'}</h2>
            <p>Selected health fields and files are encrypted. Report processing sends report content to server-side AI providers Groq and Anthropic. Those providers receive sensitive health information; processing can carry privacy and security risks. This consent is separate from account creation.</p>
            <p><b>Children:</b> processing remains blocked until an independent review verifies an adult’s age and authority. A checkbox alone is not verification. Do not upload identity documents here.</p>
            <form onSubmit={submitConsent}>
              <label className="kb-field">Who is this report for?
                <select value={subject} onChange={event => setSubject(event.target.value as ConsentSubject)}>
                  <option value="adult_self">Myself — an adult</option>
                  <option value="adult_other">Another adult</option>
                  <option value="child">A child profile I manage</option>
                </select>
              </label>
              {subject === 'child' && (
                <label className="kb-field">Owned child profile
                  <select value={profileId} onChange={event => setProfileId(event.target.value)} required>
                    <option value="">Select a profile</option>
                    {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}
                  </select>
                </label>
              )}
              <label className="kb-check-row"><input type="checkbox" checked={processing} onChange={event => setProcessing(event.target.checked)} /><span>I explicitly agree to processing my health information under the <a href="/privacy">Privacy Notice</a> (version 17 October 2026).</span></label>
              <label className="kb-check-row"><input type="checkbox" checked={adult} onChange={event => setAdult(event.target.checked)} /><span>I attest that I am an adult.</span></label>
              <label className="kb-check-row"><input type="checkbox" checked={authority} onChange={event => setAuthority(event.target.checked)} /><span>I have authority to provide this consent for the selected person. For a child, I understand processing is blocked pending independent verification.</span></label>
              {consentError && <p className="kb-message kb-error" role="alert">{consentError}</p>}
              <div className="kb-dialog-actions">
                <button type="button" className="kb-button kb-button-secondary" disabled={consentBusy} onClick={() => closeConsent(new Error('Processing consent was cancelled.'))}>Cancel</button>
                <button type="submit" className="kb-button kb-button-primary" disabled={consentBusy || !processing || !adult || !authority}>{consentBusy ? 'Recording…' : 'Give consent'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

export default PrivacyControls;
