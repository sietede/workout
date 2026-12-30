import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HelpCircle,
  Link2,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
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
    createAndLinkSheet,
    linkExistingSheet,
    syncNow,
    importDatabaseJson,
  } = useWorkoutStore();

  const [clientIdInput, setClientIdInput] = useState(syncConfig.googleClientId);
  const [sheetUrlInput, setSheetUrlInput] = useState(syncConfig.spreadsheetUrl || syncConfig.spreadsheetId);
  const [newSheetTitle, setNewSheetTitle] = useState('IronLog Workout Tracker');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [showOauthHelp, setShowOauthHelp] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runAction = async (label: string, fn: () => Promise<void>, successMessage: string) => {
    setBusyAction(label);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ kind: 'success', text: successMessage });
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
    triggerDownload(`ironlog-sets-${getLocalDateIso()}.csv`, csv, 'text/csv;charset=utf-8;');
    setFeedback({ kind: 'success', text: `Exported ${db.sets.length} sets as CSV.` });
  };

  const handleExportJson = () => {
    triggerDownload(
      `ironlog-backup-${getLocalDateIso()}.json`,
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

  return (
    <section className="stack-md" aria-label="Sync and Data">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sync &amp; Data</h1>
          <p className="page-subtitle">
            Local-first IndexedDB storage + Bring-Your-Own Google Sheet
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

      {/* BYO Google Sheets Sync Card */}
      <div className="surface-card stack-md">
        <div className="row-between">
          <div className="row-wrap" style={{ gap: 8 }}>
            <FileSpreadsheet size={18} color="var(--accent-green)" />
            <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
              Google Sheets Backup
            </h2>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={() => setShowOauthHelp((v) => !v)}
          >
            <HelpCircle size={15} />
            Setup guide
          </button>
        </div>

        <p className="field-hint">
          Syncs 6 structured tabs (<code>Exercises</code>, <code>Routines</code>,{' '}
          <code>RoutineExercises</code>, <code>Sessions</code>, <code>SessionExercises</code>,{' '}
          <code>Sets</code>) directly to your own Google Sheet so external AI agents and spreadsheets
          can inspect your progress anytime.
        </p>

        {showOauthHelp && (
          <div className="alert-banner alert-banner--info stack-sm">
            <strong>2-Minute Google Cloud OAuth Setup (Free, no billing):</strong>
            <ol style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.5 }}>
              <li>
                Open Google Cloud Console → create/select a project → enable{' '}
                <strong>Google Sheets API</strong>.
              </li>
              <li>
                Go to <strong>Google Auth Platform → Audience</strong> (Testing mode) and add your
                Gmail under Test Users.
              </li>
              <li>
                Create an <strong>OAuth 2.0 Web Client ID</strong> and add Authorized JavaScript
                Origin: <span className="code-chip">{origin}</span>
              </li>
              <li>Paste the Client ID below and click Sign in with Google.</li>
            </ol>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="google-client-id-input">
            Google OAuth Client ID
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

        {!isGoogleConnected ? (
          <button
            id="connect-google-btn"
            type="button"
            className="btn btn--primary btn--full"
            disabled={!clientIdInput.trim() || busyAction !== null}
            onClick={() =>
              runAction(
                'connect',
                () => connectGoogleAccount(clientIdInput),
                'Connected to Google Sheets.'
              )
            }
          >
            <Cloud size={17} />
            {busyAction === 'connect' ? 'Signing in…' : 'Sign in with Google'}
          </button>
        ) : (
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
                onClick={disconnectGoogleAccount}
              >
                <LogOut size={14} />
                Disconnect
              </button>
            </div>

            {syncConfig.spreadsheetId ? (
              <div className="setup-card stack-sm">
                <div className="row-between">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {syncConfig.spreadsheetTitle || 'Linked Workout Sheet'}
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
                    style={{ textDecoration: 'none' }}
                  >
                    Open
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
                    Auto-sync after changes
                  </label>
                  <button
                    id="sync-now-btn"
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('sync', () => syncNow(), 'Synced with Google Sheets.')
                    }
                  >
                    <RefreshCw size={14} />
                    {busyAction === 'sync' ? 'Syncing…' : 'Sync Now'}
                  </button>
                </div>
              </div>
            ) : null}

            <hr className="divider" />

            <div className="stack-sm">
              <p className="section-label" style={{ margin: 0 }}>
                Create a Fresh 6-Tab Workout Sheet
              </p>
              <div className="row-between">
                <input
                  className="input"
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Spreadsheet title"
                />
                <button
                  id="create-sheet-btn"
                  type="button"
                  className="btn btn--secondary"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction(
                      'create',
                      () => createAndLinkSheet(newSheetTitle.trim() || 'IronLog Workout Tracker'),
                      'Created and synced your new 6-tab Google Sheet.'
                    )
                  }
                >
                  {busyAction === 'create' ? 'Creating…' : 'Create'}
                </button>
              </div>
            </div>

            <div className="stack-sm">
              <p className="section-label" style={{ margin: 0 }}>
                Or Link an Existing Google Sheet
              </p>
              <div className="row-between">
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
                    runAction(
                      'link',
                      () => linkExistingSheet(sheetUrlInput),
                      'Linked and synced with your Google Sheet.'
                    )
                  }
                >
                  <Link2 size={15} />
                  Link
                </button>
              </div>
            </div>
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
