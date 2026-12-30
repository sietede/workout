import React, { useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { BottomNav, type NavTab } from './components/BottomNav';
import { ExercisesView } from './components/ExercisesView';
import { RoutinesView } from './components/RoutinesView';
import { SetLoggerView } from './components/SetLoggerView';
import { SettingsSyncView } from './components/SettingsSyncView';
import { TodayView } from './components/TodayView';
import { getLocalDateIso } from './domain/workoutLogic';
import { useWorkoutStore, WorkoutStoreProvider } from './hooks/useWorkoutStore';

const AppContent: React.FC = () => {
  const { loaded, syncStatus } = useWorkoutStore();
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateIso());
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [loggingTarget, setLoggingTarget] = useState<{
    sessionId: number;
    exerciseId: number;
  } | null>(null);

  const renderSyncBadge = () => {
    switch (syncStatus) {
      case 'synced':
        return (
          <button
            type="button"
            className="sync-pill sync-pill--synced"
            onClick={() => {
              setLoggingTarget(null);
              setActiveTab('sync');
            }}
          >
            <Cloud size={13} />
            Synced
          </button>
        );
      case 'syncing':
        return (
          <button
            type="button"
            className="sync-pill sync-pill--syncing"
            onClick={() => {
              setLoggingTarget(null);
              setActiveTab('sync');
            }}
          >
            <RefreshCw size={13} />
            Syncing…
          </button>
        );
      case 'pending':
        return (
          <button
            type="button"
            className="sync-pill sync-pill--pending"
            onClick={() => {
              setLoggingTarget(null);
              setActiveTab('sync');
            }}
          >
            <Cloud size={13} />
            Pending
          </button>
        );
      case 'error':
        return (
          <button
            type="button"
            className="sync-pill sync-pill--error"
            onClick={() => {
              setLoggingTarget(null);
              setActiveTab('sync');
            }}
          >
            <CloudOff size={13} />
            Sync error
          </button>
        );
      default:
        return (
          <button
            type="button"
            className="sync-pill"
            onClick={() => {
              setLoggingTarget(null);
              setActiveTab('sync');
            }}
          >
            <Cloud size={13} />
            Local
          </button>
        );
    }
  };

  if (!loaded) {
    return (
      <div className="app-shell">
        <main className="main-content" style={{ justifyContent: 'center', alignItems: 'center' }}>
          <p className="text-secondary">Loading workout log…</p>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <img src="./icon.svg" alt="" className="brand-logo" />
          <span className="brand-title">IronLog</span>
        </div>
        {renderSyncBadge()}
      </header>

      <main className={`main-content ${loggingTarget ? 'main-content--logger' : ''}`}>
        {loggingTarget ? (
          <SetLoggerView
            key={`${loggingTarget.sessionId}-${loggingTarget.exerciseId}`}
            sessionId={loggingTarget.sessionId}
            exerciseId={loggingTarget.exerciseId}
            onBack={() => setLoggingTarget(null)}
          />
        ) : activeTab === 'today' ? (
          <TodayView
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            activeSessionId={activeSessionId}
            onSelectSession={setActiveSessionId}
            onOpenExerciseLogger={(sessionId, exerciseId) =>
              setLoggingTarget({ sessionId, exerciseId })
            }
            onGoToRoutines={() => setActiveTab('routines')}
          />
        ) : activeTab === 'routines' ? (
          <RoutinesView />
        ) : activeTab === 'exercises' ? (
          <ExercisesView />
        ) : (
          <SettingsSyncView />
        )}
      </main>

      {!loggingTarget && (
        <BottomNav
          activeTab={activeTab}
          onChange={(tab) => {
            setLoggingTarget(null);
            setActiveTab(tab);
          }}
        />
      )}
    </div>
  );
};

export function App() {
  return (
    <WorkoutStoreProvider>
      <AppContent />
    </WorkoutStoreProvider>
  );
}

export default App;
