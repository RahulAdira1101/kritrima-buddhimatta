import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { PrivacyLinks } from '../privacy/PrivacyControls';
import RetentionPreview from '../privacy/RetentionPreview';
import '../privacy/privacy.css';

type Profile = { id: number; displayName: string; approxAge: number | null };
type PrivacyRequest = { id: number; kind: string; status: string; createdAt: string; dueAt?: string | null; response?: string | null };
type MeData = {
  authenticated: boolean;
  email?: string;
  admin?: boolean;
  consentActive: boolean;
  profiles: Profile[];
  guardians: { profileId: number; status: string }[];
  requests: PrivacyRequest[];
  retention: Record<string, unknown>;
};
type AdminRequest = {
  id: number; kind: string; userId: number; status: string; details: string;
  profileId?: number | null; createdAt: string; dueAt?: string | null; response?: string | null;
};
type RequestKind = 'access' | 'correction' | 'erasure' | 'withdrawal' | 'nomination' | 'grievance' | 'guardian';
const API = '/api/privacy';

async function parseResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The request could not be completed. Please try again.');
  return data;
}
function niceDate(value?: string | null) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
function humanize(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase());
}

function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="kb-privacy-root">
      <header className="kb-privacy-header">
        <div className="kb-privacy-header-inner">
          <a className="kb-wordmark" href="/">Kritrima Buddhimattā</a>
          <PrivacyLinks />
        </div>
      </header>
      <main className="kb-privacy-content">{children}</main>
      <footer className="kb-footer"><div className="kb-footer-inner">
        <PrivacyLinks />
        <p className="kb-footnote">Privacy information for a health-report understanding service. This notice describes current implementation limits; it is not a legal certification.</p>
      </div></footer>
    </div>
  );
}

function NoticePage({ path }: { path: string }) {
  if (path === '/cookie-policy') return (
    <PublicFrame>
      <p className="kb-kicker">Browser storage and sessions</p>
      <h1>Cookie policy</h1>
      <p className="kb-lede">Only essential session cookies are intended to keep sign-in working. They expire within 7 days. This is not a tracking or advertising-cookie programme.</p>
      <div className="kb-notice-box"><b>Limits we will not overstate</b><p>No advertising or tracking has been added by this product. Platform-injected analytics may be outside our control, and we cannot assert they are absent or controlled. Cookie preferences are saved in this browser under <code>kb_privacy_preferences_v1</code>; choosing “remember” is optional and off by default.</p></div>
      <h2>Manage your choice</h2>
      <p>Use the button below to review the choice at any time. Accept and reject choices are presented with equal prominence.</p>
      <button type="button" className="kb-button kb-button-secondary" onClick={() => window.dispatchEvent(new Event('kb:open-privacy'))}>Open cookie preferences</button>
      <h2>Third-party requests</h2>
      <p>Browser OCR and remote font requests may connect to their respective providers depending on which features and fonts load. Session and service requests may also reveal technical metadata to database and hosting providers. See the <a href="/privacy">privacy notice</a> for the fuller data and recipient list.</p>
    </PublicFrame>
  );

  if (path === '/grievance-officer') return (
    <PublicFrame>
      <p className="kb-kicker">Concern, complaint, or request</p>
      <h1>Grievance process</h1>
      <div className="kb-notice-box"><b>Operator details are pending confirmation.</b><p>We do not publish an unverified officer name, legal entity name, postal address, or email address. This service is not release-ready until the operator confirms and publishes those details.</p></div>
      <p className="kb-lede">A durable in-app grievance intake is available through the privacy account below. You can submit a grievance and follow its status from the same account. Sign in or register with an adult attestation; the privacy account is separate from a medical report account.</p>
      <a className="kb-button kb-button-primary" href="/data-rights#request-form">Open in-app grievance intake</a>
      <h2>What happens next</h2>
      <p>The service records the request and a due date when provided by the API. A submitted request is not a promise of resolution by a particular date unless that date is shown in your account. Do not include unnecessary health details or identity documents.</p>
      <p>For statutory information, consult the official <a href="https://www.meity.gov.in/data-protection-framework" target="_blank" rel="noreferrer">Ministry of Electronics and Information Technology data-protection framework</a>. This page does not certify legal compliance.</p>
    </PublicFrame>
  );

  if (path === '/children-policy') return (
    <PublicFrame>
      <p className="kb-kicker">Age and authority safeguards</p>
      <h1>Children’s policy</h1>
      <p className="kb-lede">A child’s health report is not processed on the strength of a checkbox alone. Processing remains blocked until an independent review verifies an adult’s age and authority to act for the child.</p>
      <h2>Guardian workflow</h2>
      <ol>
        <li>Create a child profile in Data rights using only a display name, approximate age, and relationship.</li>
        <li>Submit a guardian-verification request for that profile with minimal details.</li>
        <li>Wait for independent review. The service does not ask you to upload identity documents into this workflow.</li>
      </ol>
      <div className="kb-notice-box"><b>Do not upload identity-document images.</b><p>Verification references entered by an administrator must be non-sensitive references only. Do not include document contents, numbers, or images in a request or response.</p></div>
      <p>We do not claim that a self-attestation alone verifies a child’s age or guardian authority. Children’s processing must stay disabled unless the backend independently validates both age and authority.</p>
      <a className="kb-button kb-button-primary" href="/data-rights">Go to Data rights</a>
    </PublicFrame>
  );

  return (
    <PublicFrame>
      <p className="kb-kicker">Notice version · 17 October 2026</p>
      <h1>Understand what happens to your health information</h1>
      <p className="kb-lede">Kritrima Buddhimattā helps people in India understand medical reports. Reports and health details are sensitive. This notice separates what the service does from what is not yet verified.</p>
      <div className="kb-notice-box"><b>Release readiness matters.</b><p>Operator contact details are pending confirmation. Backup and provider retention have not been verified, so we cannot promise immediate removal from every backup or provider system. The 12-month inactive-account deletion policy is not enabled until its 30-day warning workflow is validated.</p></div>
      <h2>Information used</h2>
      <ul>
        <li>Report files and extracted report text, including health findings and selected health fields.</li>
        <li>Account information such as email and authentication/session data.</li>
        <li>Profile display name, approximate age and relationship when family profiles are used.</li>
        <li>Privacy choices, consent version and status, rights requests and grievance communications.</li>
        <li>Technical request information needed for security and service operation. We do not claim all metadata is encrypted.</li>
      </ul>
      <h2>Recipients and transfers in the service flow</h2>
      <ul>
        <li>Server-side AI processing may send report content to Groq and Anthropic to generate explanations.</li>
        <li>Resend may process email addresses and message content for service email.</li>
        <li>Database and hosting providers store or serve account and report data. Their backup and retention periods have not been verified.</li>
        <li>Browser OCR and remotely requested fonts can contact their respective providers from your device, depending on the feature and page loaded.</li>
      </ul>
      <p>Selected health fields and files are encrypted. This is a scoped statement, not a claim that every field, log, or metadata item is encrypted.</p>
      <h2>Retention currently described</h2>
      <ul>
        <li>New ownership-tagged orphan uploads and temporary AI results: 24 hours, with expired results unavailable to requests and hourly cleanup. Older untracked files/caches are quarantined from new processing and require a separately reviewed purge; they have not been silently deleted.</li>
        <li>Saved reports: until deletion is completed. Removal from backups or provider systems may take longer; immediate removal cannot be promised.</li>
        <li>Essential session cookies: up to 7 days.</li>
        <li>Account inactivity: the approved 12-month period after a 30-day warning is not enabled until the warning workflow is validated.</li>
      </ul>
      <h2>Your choices and rights</h2>
      <p>From Data rights, you can request access, correction, erasure, withdrawal of processing consent, nomination, or submit a grievance. Erasure is a separate destructive action; withdrawal stops processing and reminders but does not itself delete stored data.</p>
      <h2>AI processing and consent</h2>
      <p>Processing requires an explicit, unselected-by-default consent action. Reports may be sent to Groq and Anthropic. Consider the sensitivity of your report and the risks of sharing it with service providers before agreeing.</p>
      <p>Children’s processing is blocked until independent adult-age and authority review. A checkbox is not sufficient verification.</p>
      <h2>Legal reference</h2>
      <p>Read the official <a href="https://www.meity.gov.in/data-protection-framework" target="_blank" rel="noreferrer">MeitY data-protection framework</a>. This implementation notice is not legal advice or a certification of compliance with India’s Digital Personal Data Protection Act.</p>
      <a className="kb-button kb-button-primary" href="/data-rights">Manage data rights</a>
    </PublicFrame>
  );
}

export interface PrivacyCenterProps { path?: string }
export default function PrivacyCenter({ path }: PrivacyCenterProps) {
  const currentPath = path || window.location.pathname.replace(/\/+$/, '') || '/privacy';
  if (currentPath !== '/data-rights') return <NoticePage path={currentPath} />;
  return <DataRightsPage />;
}

function DataRightsPage() {
  const [me, setMe] = useState<MeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [adminRequests, setAdminRequests] = useState<AdminRequest[]>([]);
  const [adminError, setAdminError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [kind, setKind] = useState<RequestKind>('access');
  const [details, setDetails] = useState('');
  const [requestPassword, setRequestPassword] = useState('');
  const [profileId, setProfileId] = useState('');
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileAge, setNewProfileAge] = useState('');
  const [reauthPassword, setReauthPassword] = useState('');
  const [eraseConfirmation, setEraseConfirmation] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${API}/me`, { credentials: 'include' });
      const data = await parseResponse(response) as MeData;
      setMe(data);
      setEmail(data.email || '');
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load privacy account status.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const fetchAdmin = useCallback(async () => {
    setAdminError('');
    try {
      const response = await fetch(`${API}/admin/requests`, { credentials: 'include' });
      const data = await parseResponse(response);
      setAdminRequests(Array.isArray(data.requests) ? data.requests : []);
    } catch (cause) {
      setAdminError(cause instanceof Error ? cause.message : 'Could not load the administrative queue.');
    }
  }, []);
  useEffect(() => {
    if (!me?.admin) return;
    const timer = window.setTimeout(() => { void fetchAdmin(); }, 0);
    return () => window.clearTimeout(timer);
  }, [me?.admin, fetchAdmin]);

  const sessionSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('session'); setError(''); setMessage('');
    try {
      const response = await fetch(`${API}/session`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, register, adult: true }),
      });
      if (!response.ok) {
        await response.json().catch(() => ({}));
        throw new Error(register
          ? 'Unable to create an account with those details. Check the requirements and try again.'
          : 'Unable to sign in with those details. Check them and try again.');
      }
      setPassword('');
      setMessage(register ? 'Privacy account created and signed in.' : 'Signed in to your privacy account.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign in or register. Check your details and try again.');
    } finally { setBusy(''); }
  };

  const createRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (kind === 'guardian' && !profileId) {
      setError('Select the child profile for this guardian-verification request.');
      return;
    }
    setBusy('request'); setError(''); setMessage('');
    try {
      await parseResponse(await fetch(`${API}/requests`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, details, password: requestPassword, ...(profileId ? { profileId: Number(profileId) } : {}) }),
      }));
      setDetails(''); setRequestPassword('');
      setMessage('Your request was submitted. Its status and any due date will appear below.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Request was not submitted.');
    } finally { setBusy(''); }
  };

  const createChildProfile = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('profile'); setError(''); setMessage('');
    try {
      const response = await fetch('/api/profiles', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: newProfileName, approxAge: newProfileAge === '' ? null : Number(newProfileAge), relationship: 'child' }),
      });
      const created = await parseResponse(response) as Profile;
      setNewProfileName(''); setNewProfileAge(''); setProfileId(String(created.id));
      setMessage('Child profile created. Submit a guardian-verification request below; processing stays blocked until independent review.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the child profile.');
    } finally { setBusy(''); }
  };

  const downloadExport = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('export'); setError(''); setMessage('');
    try {
      const response = await fetch(`${API}/export`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: reauthPassword }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Export could not be created.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'kritrima-privacy-export.json';
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      setReauthPassword('');
      setMessage('Your privacy export was downloaded. It does not include account secrets.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Export could not be created.');
    } finally { setBusy(''); }
  };

  const withdraw = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('withdraw'); setError(''); setMessage('');
    try {
      await parseResponse(await fetch(`${API}/withdraw`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: reauthPassword }),
      }));
      setReauthPassword('');
      setMessage('Processing consent withdrawn. Processing and reminders are stopped; your account and saved reports are not deleted.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Withdrawal was not completed.');
    } finally { setBusy(''); }
  };

  const erase = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('erase'); setError(''); setMessage('');
    try {
      await parseResponse(await fetch(`${API}/erase`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: reauthPassword, confirmation: eraseConfirmation }),
      }));
      // Successful server-side deletion is the only point at which local state is cleared.
      try {
        for (const key of Object.keys(localStorage)) if (key.startsWith('kb')) localStorage.removeItem(key);
      } catch { /* Browser storage may be unavailable; the server deletion succeeded. */ }
      try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith('kb')) sessionStorage.removeItem(key);
      } catch { /* Browser storage may be unavailable; the server deletion succeeded. */ }
      window.dispatchEvent(new Event('kb:clear-private-data'));
      window.location.assign('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Account erasure was not completed.');
      setBusy('');
    }
  };

  const patchAdminRequest = async (request: AdminRequest, status: string, responseText: string, verifyGuardian: boolean, verificationReference: string, adultAgeVerified: boolean, authorityVerified: boolean) => {
    setBusy(`admin-${request.id}`); setAdminError('');
    try {
      await parseResponse(await fetch(`${API}/admin/requests/${request.id}`, {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status, response: responseText,
          ...(verifyGuardian ? { verifyGuardian: true, verificationReference, adultAgeVerified, authorityVerified } : {}),
        }),
      }));
      await fetchAdmin();
    } catch (cause) {
      setAdminError(cause instanceof Error ? cause.message : 'Administrative update failed.');
    } finally { setBusy(''); }
  };

  const profiles = useMemo(() => me?.profiles || [], [me?.profiles]);

  return (
    <PublicFrame>
      <p className="kb-kicker">Independent privacy account</p>
      <h1>Data rights, in your hands</h1>
      <p className="kb-lede">Sign in or register here to manage privacy requests. This privacy account is independent of medical report sign-in. Password re-authentication is required for every rights request and sensitive action.</p>
      {loading && <div className="kb-panel" aria-live="polite"><p>Loading privacy account status…</p><div className="kb-skeleton" aria-hidden="true" /></div>}
      {loadError && <p className="kb-message kb-error" role="alert">{loadError} <button className="kb-link-button" type="button" onClick={() => void refresh()}>Retry</button></p>}
      {message && <p className="kb-message kb-success" role="status">{message}</p>}
      {error && <p className="kb-message kb-error" role="alert">{error}</p>}

      {!me?.authenticated && !loading && (
        <section className="kb-panel" aria-labelledby="kb-account-title">
          <h2 id="kb-account-title">{register ? 'Create a privacy account' : 'Sign in to your privacy account'}</h2>
          <p>This sign-in does not create, open, or attach a medical report. Registration requires a password of at least 10 characters and an adult-only attestation.</p>
          <form onSubmit={sessionSubmit}>
            <div className="kb-form-grid">
              <label className="kb-field">Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
              <label className="kb-field">Password<input type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : undefined} required value={password} onChange={event => setPassword(event.target.value)} /></label>
            </div>
            {register && <label className="kb-check-row"><input type="checkbox" required /><span>I attest that I am an adult. This self-attestation does not verify age or guardian authority for children.</span></label>}
            <div className="kb-form-actions">
              <button className="kb-button kb-button-primary" type="submit" disabled={busy === 'session'}>{busy === 'session' ? 'Working…' : register ? 'Register' : 'Sign in'}</button>
              <button className="kb-button kb-button-secondary" type="button" onClick={() => { setRegister(!register); setError(''); setMessage(''); }}>{register ? 'I already have an account' : 'Register a privacy account'}</button>
            </div>
          </form>
        </section>
      )}

      {me?.authenticated && (
        <>
          <section className="kb-panel" aria-labelledby="kb-status-title">
            <h2 id="kb-status-title">Privacy account status</h2>
            <p>Signed in as <b>{me.email || 'account holder'}</b></p>
            <p>Health-data processing consent: <span className="kb-status">{me.consentActive ? 'Active' : 'Not active'}</span></p>
            <p className="kb-footnote">Withdrawal stops processing and reminders. It does not delete the account or saved reports.</p>
            <button className="kb-button kb-button-secondary" type="button" onClick={() => void refresh()} disabled={loading}>Refresh status</button>
          </section>

          <section className="kb-panel" id="request-form" aria-labelledby="kb-requests-title">
            <h2 id="kb-requests-title">Submit a rights request or grievance</h2>
            <p>Use only the details needed to identify and fulfil your request. Password re-authentication is required. Do not submit identity documents or unnecessary health details.</p>
            <form onSubmit={createRequest}>
              <div className="kb-form-grid">
                <label className="kb-field">Request type
                  <select value={kind} onChange={event => setKind(event.target.value as RequestKind)}>
                    <option value="access">Access</option><option value="correction">Correction</option>
                    <option value="erasure">Erasure request</option><option value="withdrawal">Withdraw consent</option>
                    <option value="nomination">Nomination</option><option value="grievance">Grievance</option>
                    <option value="guardian">Guardian verification</option>
                  </select>
                </label>
                {(kind === 'guardian' || kind === 'erasure') && <label className="kb-field">Profile, if applicable
                  <select value={profileId} onChange={event => setProfileId(event.target.value)}>
                    <option value="">Account / no profile</option>
                    {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}
                  </select>
                </label>}
              </div>
              <label className="kb-field">Details<textarea required maxLength={4000} value={details} onChange={event => setDetails(event.target.value)} placeholder="Describe what you need, using the minimum necessary information." /></label>
              <label className="kb-field">Account password for re-authentication<input type="password" autoComplete="current-password" required value={requestPassword} onChange={event => setRequestPassword(event.target.value)} /></label>
              {kind === 'guardian' && <p className="kb-message kb-info">Guardian review must independently verify adult age and authority. Do not upload or paste identity-document content. Use this request only with minimal details.</p>}
              <button className="kb-button kb-button-primary" type="submit" disabled={busy === 'request'}>{busy === 'request' ? 'Submitting…' : 'Submit request'}</button>
            </form>
          </section>

          <section className="kb-panel" aria-labelledby="kb-profile-title">
            <h2 id="kb-profile-title">Child profiles and guardian review</h2>
            <p>Create a profile using limited details only. Child report processing remains blocked until independent adult-age and authority checks are complete.</p>
            <form onSubmit={createChildProfile}>
              <div className="kb-form-grid">
                <label className="kb-field">Display name<input required maxLength={100} value={newProfileName} onChange={event => setNewProfileName(event.target.value)} /></label>
                <label className="kb-field">Approximate age in years<input type="number" min="0" max="17" value={newProfileAge} onChange={event => setNewProfileAge(event.target.value)} /></label>
              </div>
              <p className="kb-footnote">The profile is recorded with relationship “child”. The label does not verify guardian authority.</p>
              <button className="kb-button kb-button-secondary" type="submit" disabled={busy === 'profile'}>{busy === 'profile' ? 'Creating…' : 'Create child profile'}</button>
            </form>
            {profiles.length > 0 && <div className="kb-table-wrap"><table className="kb-table"><thead><tr><th>Profile</th><th>Approx. age</th><th>Guardian review</th></tr></thead><tbody>
              {profiles.map(profile => {
                const guardian = me.guardians?.find(item => item.profileId === profile.id);
                return <tr key={profile.id}><td>{profile.displayName}</td><td>{profile.approxAge ?? 'Not recorded'}</td><td>{guardian?.status || 'Not requested / not verified'}</td></tr>;
              })}
            </tbody></table></div>}
          </section>

          <section className="kb-panel" aria-labelledby="kb-history-title">
            <h2 id="kb-history-title">Request history</h2>
            {!me.requests?.length ? <p>No privacy requests are recorded yet. When submitted, their status and any due date will appear here.</p> : (
              <div className="kb-table-wrap"><table className="kb-table"><thead><tr><th>Type</th><th>Status</th><th>Submitted</th><th>Due</th><th>Response</th></tr></thead><tbody>
                {me.requests.map(request => <tr key={request.id}><td>{humanize(request.kind)}</td><td><span className="kb-status">{humanize(request.status)}</span></td><td>{niceDate(request.createdAt)}</td><td>{niceDate(request.dueAt)}</td><td>{request.response || 'No response yet'}</td></tr>)}
              </tbody></table></div>
            )}
          </section>

          <section className="kb-panel" aria-labelledby="kb-export-title">
            <h2 id="kb-export-title">Download your data</h2>
            <p>The export is a JSON file and excludes account secrets. Confirm your password again to create it.</p>
            <form onSubmit={downloadExport}><label className="kb-field">Password<input type="password" required value={reauthPassword} onChange={event => setReauthPassword(event.target.value)} /></label>
              <button className="kb-button kb-button-secondary" type="submit" disabled={busy === 'export'}>{busy === 'export' ? 'Preparing export…' : 'Download JSON export'}</button>
            </form>
          </section>

          <section className="kb-panel" aria-labelledby="kb-withdraw-title">
            <h2 id="kb-withdraw-title">Withdraw processing consent</h2>
            <p>This stops processing and reminders. It does not delete your account or saved reports. For deletion, use the separate destructive action below.</p>
            <form onSubmit={withdraw}><label className="kb-field">Password<input type="password" required value={reauthPassword} onChange={event => setReauthPassword(event.target.value)} /></label>
              <button className="kb-button kb-button-secondary" type="submit" disabled={busy === 'withdraw'}>{busy === 'withdraw' ? 'Withdrawing…' : 'Withdraw consent'}</button>
            </form>
          </section>

          <section className="kb-panel" aria-labelledby="kb-erase-title">
            <h2 id="kb-erase-title">Erase account and medical data</h2>
            <p>This is destructive and removes your account and medical data. It is not the same as withdrawing consent. Backup and provider retention are unverified, so immediate removal from every backup or provider cannot be promised.</p>
            <form onSubmit={erase}>
              <label className="kb-field">Type <code>DELETE MY ACCOUNT</code> exactly<input required value={eraseConfirmation} onChange={event => setEraseConfirmation(event.target.value)} /></label>
              <label className="kb-field">Password for re-authentication<input type="password" required value={reauthPassword} onChange={event => setReauthPassword(event.target.value)} /></label>
              <button className="kb-button kb-button-danger" type="submit" disabled={busy === 'erase' || eraseConfirmation !== 'DELETE MY ACCOUNT'}>{busy === 'erase' ? 'Erasing…' : 'Erase account and medical data'}</button>
            </form>
          </section>

          {me.admin && <><RetentionPreview /><AdminQueue requests={adminRequests} error={adminError} busy={busy} onRefresh={() => void fetchAdmin()} onUpdate={patchAdminRequest} /></>}
        </>
      )}

      {!loading && !loadError && !me?.authenticated && (
        <p className="kb-footnote">For a complaint, use the in-app grievance intake after signing in or registering. Operator contact details are pending confirmation and are not represented as available.</p>
      )}
    </PublicFrame>
  );
}

function AdminQueue({ requests, error, busy, onRefresh, onUpdate }: {
  requests: AdminRequest[];
  error: string;
  busy: string;
  onRefresh: () => void;
  onUpdate: (request: AdminRequest, status: string, response: string, verifyGuardian: boolean, reference: string, adultAgeVerified: boolean, authorityVerified: boolean) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<number, { status: string; response: string; verify: boolean; reference: string; age: boolean; authority: boolean }>>({});
  const draftFor = (request: AdminRequest) => drafts[request.id] || {
    status: request.status, response: request.response || '', verify: false, reference: '', age: false, authority: false,
  };
  const setDraft = (request: AdminRequest, key: string, value: string | boolean) => setDrafts(old => ({
    ...old, [request.id]: { ...draftFor(request), [key]: value },
  }));
  return (
    <section className="kb-panel" aria-labelledby="kb-admin-title">
      <h2 id="kb-admin-title">Privacy request administration</h2>
      <p>Verification references must be non-sensitive references only. Never enter identity-document content, numbers, or images here.</p>
      {error && <p className="kb-message kb-error" role="alert">{error}</p>}
      <button className="kb-button kb-button-secondary" type="button" onClick={onRefresh}>Refresh administrative queue</button>
      {!requests.length ? <p>No administrative requests are available.</p> : <div className="kb-card-list">
        {requests.map(request => {
          const draft = draftFor(request);
          return <article className="kb-request-card" key={request.id}>
            <h3>Request {request.id} · {humanize(request.kind)}</h3>
            <p>User {request.userId} · {humanize(request.status)} · received {niceDate(request.createdAt)} · due {niceDate(request.dueAt)}</p>
            {request.profileId && <p>Profile ID: {request.profileId}</p>}
            <p><b>Request details:</b> {request.details}</p>
            <label className="kb-field">Status<select value={draft.status} onChange={event => setDraft(request, 'status', event.target.value)}>
              <option value="received">Received</option><option value="in_review">In review</option><option value="resolved">Resolved</option><option value="rejected">Rejected</option>
            </select></label>
            <label className="kb-field">Response<textarea value={draft.response} onChange={event => setDraft(request, 'response', event.target.value)} maxLength={4000} /></label>
            {request.kind === 'guardian' && <div className="kb-notice-box">
              <b>Independent guardian review — do not rely on declarations</b>
              <p>Set these verification flags only when actual independent evidence has been reviewed and both adult age and legal authority have been verified. A request, checkbox, or requester declaration is not evidence. Do not enter identity-document contents; use a non-sensitive reference only.</p>
              <label className="kb-check-row"><input type="checkbox" checked={draft.age} onChange={event => setDraft(request, 'age', event.target.checked)} /><span>Adult age independently verified</span></label>
              <label className="kb-check-row"><input type="checkbox" checked={draft.authority} onChange={event => setDraft(request, 'authority', event.target.checked)} /><span>Authority independently verified</span></label>
              <label className="kb-field">Non-sensitive verification reference<input value={draft.reference} onChange={event => setDraft(request, 'reference', event.target.value)} maxLength={200} /></label>
              <label className="kb-check-row"><input type="checkbox" checked={draft.verify} onChange={event => setDraft(request, 'verify', event.target.checked)} /><span>Submit guardian verification decision</span></label>
            </div>}
            <button className="kb-button kb-button-primary" type="button" disabled={busy === `admin-${request.id}`} onClick={() => void onUpdate(
              request, draft.status, draft.response, draft.verify, draft.reference, draft.age, draft.authority,
            )}>{busy === `admin-${request.id}` ? 'Saving…' : 'Save request update'}</button>
          </article>;
        })}
      </div>}
    </section>
  );
}
