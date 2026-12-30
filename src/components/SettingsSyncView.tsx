import React, { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Unlink,
  Upload,
} from 'lucide-react';
import { DEFAULT_GOOGLE_CLIENT_ID } from '../config';
import { exportSetsToCsv, getLocalDateIso } from '../domain/workoutLogic';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import type { WorkoutDatabase } from '../types/models';

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SettingsSyncView: React.FC = () => {
  const {
    db,
    syncConfig,
    unsynced,
    syncStatus,
    syncError,
    isGoogleConnected,
    updateSyncConfig,
    connectGoogleAccount,
    disconnectGoogleAccount,
    unlinkSheet,
    createAndLinkSheet,
    linkExistingSheet,
    syncNow,
    importDatabaseJson,
  } = useWorkoutStore();

  const hasBakedClientId = DEFAULT_GOOGLE_CLIENT_ID.length > 0;
  const [clientIdInput, setClientIdInput] = useState(syncConfig.googleClientId);
  const [showAdvancedClientId, setShowAdvancedClientId] = useState(false);
  const [showManualLink, setShowManualLink] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('Workout Tracker');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveClientId = (clientIdInput || syncConfig.googleClientId || DEFAULT_GOOGLE_CLIENT_ID).trim();

  const runAction = async (label: string, fn: () => Promise<string | void>) => {
    setBusyAction(label);
    setFeedback(null);
    try {
      const msg = await fn();
      if (msg) setFeedback({ kind: 'success', text: msg });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = () => {
    const csv = exportSetsToCsv(db.sets, db.exercises, db.routines);
    triggerDownload(`workout-sets-${getLocalDateIso()}.csv`, csv, 'text/csv;charset=utf-8;');
    setFeedback({ kind: 'success', text: `Exported ${db.sets.length} sets as CSV.` });
  };

  const handleExportJson = () => {
    triggerDownload(
      `workout-backup-${getLocalDateIso()}.json`,
      JSON.stringify(db, null, 2),
      'application/json'
    );
    setFeedback({ kind: 'success', text: 'Downloaded full JSON database backup.' });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<WorkoutDatabase>;
      if (!Array.isArray(parsed.exercises) || !Array.isArray(parsed.routines)) {
        throw new Error('Invalid backup format: missing exercises or routines arrays.');
      }
      importDatabaseJson({
        exercises: parsed.exercises,
        routines: parsed.routines,
        routineExercises: Array.isArray(parsed.routineExercises) ? parsed.routineExercises : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        sessionExercises: Array.isArray(parsed.sessionExercises) ? parsed.sessionExercises : [],
        sets: Array.isArray(parsed.sets) ? parsed.sets : [],
      });
      setFeedback({
        kind: 'success',
        text: `Imported ${parsed.exercises.length} exercises, ${parsed.routines.length} routines, and ${
          parsed.sets?.length ?? 0
        } sets.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not import JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://sietede.github.io';

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      window.setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // Clipboard may be unavailable in insecure contexts
    }
  };

  return (
    <section className="stack-md" aria-label="Sync and Data">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sync &amp; Data</h1>
          <p className="page-subtitle">
            Local-first IndexedDB storage + Private Google Sheets sync
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`alert-banner ${
            feedback.kind === 'error' ? 'alert-banner--error' : 'alert-banner--success'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {syncError && <div className="alert-banner alert-banner--error">{syncError}</div>}

      {/* Local Data Overview */}
      <div className="surface-card">
        <p className="section-label">Local Storage (Offline-Ready IndexedDB)</p>
        <div className="grid-2" style={{ gap: 8 }}>
          <div className="setup-chip" style={{ justifyContent: 'space-between' }}>
            <span className="setup-chip-label">Exercises</span>
            <span className="setup-chip-val">{db.exercises.length}</span>
          </div>
          <div className="setup-chip" style={{ justifyContent: 'space-between' }}>
            <span className="setup-chip-label">Routines</span>
            <span className="setup-chip-val">{db.routines.length}</span>
          </div>
          <div className="setup-chip" style={{ justifyContent: 'space-between' }}>
            <span className="setup-chip-label">Sessions</span>
            <span className="setup-chip-val">{db.sessions.length}</span>
          </div>
          <div className="setup-chip" style={{ justifyContent: 'space-between' }}>
            <span className="setup-chip-label">Logged Sets</span>
            <span className="setup-chip-val">{db.sets.length}</span>
          </div>
        </div>
      </div>

      {/* Streamlined Google Sheets Sync Card */}
      <div className="surface-card stack-md">
        <div className="row-between">
          <div className="row-wrap" style={{ gap: 8 }}>
            <FileSpreadsheet size={18} color="var(--accent-green)" />
            <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
              Google Sheets Backup
            </h2>
          </div>
          <span className="badge badge--neutral" style={{ gap: 4 }}>
            <ShieldCheck size={12} color="var(--accent-green)" />
            App files only
          </span>
        </div>

        {!isGoogleConnected && !syncConfig.spreadsheetId ? (
          <div className="stack-sm">
            <div className="sync-primer-grid">
              <div className="sync-primer-box">
                <p className="sync-primer-title">Without signing in (default)</p>
                <ul className="sync-primer-list">
                  <li>Full workout logging, routines, and history work offline on this device.</li>
                  <li>Export a JSON or CSV backup manually anytime below.</li>
                  <li>Data stays only in this browser (lost if browser data is cleared or phone is reset).</li>
                </ul>
              </div>

              <div className="sync-primer-box sync-primer-box--highlight">
                <p className="sync-primer-title">With Google Sheets sync (optional)</p>
                <ul className="sync-primer-list">
                  <li>Automatically backs up to a private Google Sheet in your own Drive.</li>
                  <li>Sync seamlessly across devices and keep your history if you change phones.</li>
                  <li>View, chart, or analyze your workouts in Google Sheets or with AI tools.</li>
                </ul>
              </div>
            </div>

            <div className="sync-privacy-note">
              <strong>
                Why Google mentions{' '}
                {typeof window !== 'undefined' ? window.location.hostname : 'sietede.github.io'}:
              </strong>{' '}
              This app is hosted on GitHub Pages at{' '}
              <code>
                {typeof window !== 'undefined' ? window.location.hostname : 'sietede.github.io'}
              </code>
              , so Google&apos;s sign-in screen shows that address as the site requesting access. It
              runs entirely in your browser with <strong>no developer server</strong> — your workout
              data goes directly from your device to your own Google Drive, and the app author never
              sees it. It only asks for permission to manage the{' '}
              <strong>single Workout spreadsheet it creates</strong>, never your other Drive files
              or emails.{' '}
              <a
                href="./privacy.html"
                target="_blank"
                rel="noreferrer"
                className="sync-privacy-link"
              >
                Privacy Policy <ExternalLink size={12} />
              </a>
            </div>
          </div>
        ) : (
          <p className="field-hint">
            Syncing directly from your browser to your private Google Sheet (app-created files only;
            no developer server).{' '}
            <a
              href="./privacy.html"
              target="_blank"
              rel="noreferrer"
              className="sync-privacy-link"
            >
              Privacy Policy <ExternalLink size={11} />
            </a>
          </p>
        )}

        {/* Signed-out or expired-session flow */}
        {!isGoogleConnected ? (
          <div className="stack-md">
            {syncConfig.spreadsheetId && (
              <div className="sync-primer-box stack-sm">
                <div className="row-between">
                  <strong style={{ fontSize: '0.86rem' }}>
                    Session expired{syncConfig.userEmail ? ` (${syncConfig.userEmail})` : ''}
                  </strong>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    onClick={disconnectGoogleAccount}
                  >
                    <LogOut size={14} />
                    Sign out
                  </button>
                </div>
                <p className="field-hint" style={{ margin: 0 }}>
                  Linked to{' '}
                  <strong>{syncConfig.spreadsheetTitle || 'Workout Tracker'}</strong>. Tap below to
                  reconnect and sync, or sign out to stay local / switch accounts.
                </p>
              </div>
            )}

            {!hasBakedClientId && (
              <div className="alert-banner alert-banner--info stack-sm">
                <strong>One-time setup (app owner):</strong> Create a free Google OAuth Web Client
                ID so users can sign in with 1 tap:
                <ol style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.55 }}>
                  <li>
                    Enable{' '}
                    <a
                      href="https://console.cloud.google.com/apis/library/sheets.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--text-primary)', fontWeight: 700 }}
                    >
                      Google Sheets API
                    </a>{' '}
                    and{' '}
                    <a
                      href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--text-primary)', fontWeight: 700 }}
                    >
                      Google Drive API
                    </a>
                    .
                  </li>
                  <li>
                    In{' '}
                    <a
                      href="https://console.cloud.google.com/auth/clients"
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--text-primary)', fontWeight: 700 }}
                    >
                      Google Auth Platform → Clients
                    </a>
                    , click <strong>Create client → Web application</strong> and add Authorized
                    JavaScript origin:{' '}
                    <span className="code-chip">{origin}</span>{' '}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      style={{ minHeight: 24, padding: '0 6px', display: 'inline-flex' }}
                      onClick={handleCopyOrigin}
                    >
                      {copiedOrigin ? <Check size={12} /> : <Copy size={12} />}
                      {copiedOrigin ? 'Copied' : 'Copy'}
                    </button>
                  </li>
                  <li>
                    Paste the Client ID below (or set repo variable{' '}
                    <code>VITE_GOOGLE_CLIENT_ID</code> to hide this setup box for everyone).
                  </li>
                </ol>
              </div>
            )}

            {(!hasBakedClientId || showAdvancedClientId) && (
              <div className="field">
                <label className="field-label" htmlFor="google-client-id-input">
                  Google OAuth Web Client ID
                </label>
                <input
                  id="google-client-id-input"
                  className="input mono"
                  type="text"
                  placeholder="xxxx.apps.googleusercontent.com"
                  value={clientIdInput}
                  onChange={(e) => {
                    setClientIdInput(e.target.value);
                    updateSyncConfig({ googleClientId: e.target.value.trim() });
                  }}
                />
              </div>
            )}

            <button
              id="connect-google-btn"
              type="button"
              className="btn btn--primary btn--full"
              disabled={!effectiveClientId || busyAction !== null}
              onClick={() =>
                runAction('connect', async () => {
                  const res = await connectGoogleAccount(effectiveClientId);
                  return res.autoLinkedTitle
                    ? `Signed in and synced "${res.autoLinkedTitle}".`
                    : 'Signed in with Google. Tap Create Workout Sheet to start syncing.';
                })
              }
            >
              {syncConfig.spreadsheetId ? <RefreshCw size={17} /> : <Cloud size={17} />}
              {busyAction === 'connect'
                ? syncConfig.spreadsheetId
                  ? 'Reconnecting…'
                  : 'Signing in…'
                : syncConfig.spreadsheetId
                  ? 'Reconnect Google Account'
                  : 'Sign in with Google'}
            </button>

            {hasBakedClientId && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                style={{ alignSelf: 'flex-start', paddingLeft: 0 }}
                onClick={() => setShowAdvancedClientId((v) => !v)}
              >
                <Settings2 size={14} />
                {showAdvancedClientId ? 'Hide custom Client ID' : 'Advanced: custom Client ID'}
              </button>
            )}
          </div>
        ) : (
          /* Signed-in flow */
          <div className="stack-md">
            <div className="row-between">
              <div className="row-wrap" style={{ gap: 6 }}>
                <CheckCircle2 size={16} color="var(--accent-green)" />
                <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                  {syncConfig.userEmail || 'Google account connected'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={disconnectGoogleAccount}
              >
                <LogOut size={14} />
                Sign out
              </button>
            </div>

            {syncConfig.spreadsheetId ? (
              /* Linked Sheet Card */
              <div className="setup-card stack-sm">
                <div className="row-between">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                      {syncConfig.spreadsheetTitle || 'Workout Tracker'}
                    </div>
                    <div className="field-hint mono" style={{ marginTop: 2 }}>
                      {unsynced.lastSyncedAt
                        ? `Last synced ${new Date(unsynced.lastSyncedAt).toLocaleTimeString()}`
                        : `Status: ${syncStatus}`}
                    </div>
                  </div>
                  <a
                    href={syncConfig.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--secondary btn--sm"
                    style={{ textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    Open Sheet
                    <ExternalLink size={14} />
                  </a>
                </div>

                <div className="row-between" style={{ marginTop: 4 }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.84rem',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={syncConfig.autoSync}
                      onChange={(e) => updateSyncConfig({ autoSync: e.target.checked })}
                    />
                    Auto-sync changes
                  </label>

                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      title="Unlink this spreadsheet"
                      onClick={unlinkSheet}
                    >
                      <Unlink size={14} />
                      Switch
                    </button>
                    <button
                      id="sync-now-btn"
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busyAction !== null}
                      onClick={() =>
                        runAction('sync', async () => {
                          await syncNow();
                          return 'Synced with Google Sheets.';
                        })
                      }
                    >
                      <RefreshCw size={14} />
                      {busyAction === 'sync' ? 'Syncing…' : 'Sync Now'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Signed in, no sheet linked yet: clean 1-tap Create */
              <div className="stack-md">
                <div className="field">
                  <label className="field-label" htmlFor="new-sheet-title-input">
                    Spreadsheet Name
                  </label>
                  <input
                    id="new-sheet-title-input"
                    className="input"
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="Workout Tracker"
                  />
                </div>

                <button
                  id="create-sheet-btn"
                  type="button"
                  className="btn btn--primary btn--full"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('create', async () => {
                      await createAndLinkSheet(newSheetTitle.trim() || 'Workout Tracker');
                      return 'Created and synced your 6-tab Workout Google Sheet.';
                    })
                  }
                >
                  <Plus size={17} />
                  {busyAction === 'create' ? 'Creating Sheet…' : 'Create Workout Sheet'}
                </button>

                <div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    style={{ paddingLeft: 0 }}
                    onClick={() => setShowManualLink((v) => !v)}
                  >
                    <Link2 size={14} />
                    {showManualLink
                      ? 'Hide link by URL'
                      : 'Or link a sheet previously created by Workout'}
                  </button>

                  {showManualLink && (
                    <div className="row-between" style={{ marginTop: 8 }}>
                      <input
                        className="input"
                        type="text"
                        placeholder="Paste Google Sheet URL or ID"
                        value={sheetUrlInput}
                        onChange={(e) => setSheetUrlInput(e.target.value)}
                      />
                      <button
                        id="link-sheet-btn"
                        type="button"
                        className="btn btn--secondary"
                        disabled={!sheetUrlInput.trim() || busyAction !== null}
                        onClick={() =>
                          runAction('link', async () => {
                            await linkExistingSheet(sheetUrlInput);
                            return 'Linked and synced with your Google Sheet.';
                          })
                        }
                      >
                        Link
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Portable Export & Import Card */}
      <div className="surface-card stack-sm">
        <p className="section-label" style={{ margin: 0 }}>
          Direct Export &amp; AI-Agent Files (Works 100% Offline)
        </p>
        <p className="field-hint">
          Download your self-contained <code>Sets</code> CSV or complete JSON backup anytime.
        </p>
        <div className="grid-2" style={{ marginTop: 4 }}>
          <button
            id="export-csv-btn"
            type="button"
            className="btn btn--secondary"
            onClick={handleExportCsv}
          >
            <Download size={16} />
            Sets CSV
          </button>
          <button
            id="export-json-btn"
            type="button"
            className="btn btn--secondary"
            onClick={handleExportJson}
          >
            <Download size={16} />
            Full JSON
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={handleImportJson}
        />
        <button
          id="import-json-btn"
          type="button"
          className="btn btn--ghost btn--full"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={15} />
          Restore from JSON Backup
        </button>
      </div>
    </section>
  );
};
