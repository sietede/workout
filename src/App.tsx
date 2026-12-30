import React, { useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { ExercisesView } from './components/ExercisesView';
import { RoutinesView } from './components/RoutinesView';
import { SetLoggerView } from './components/SetLoggerView';
import { SettingsSyncView } from './components/SettingsSyncView';
import { TodayView } from './components/TodayView';
import { getLocalDateIso } from './domain/workoutLogic';
import { NavigationProvider, useAppNavigation } from './hooks/useAppNavigation';
import { useWorkoutStore, WorkoutStoreProvider } from './hooks/useWorkoutStore';

const AppContent: React.FC = () => {
  const { loaded, syncStatus } = useWorkoutStore();
  const {
    route,
    goToTab,
    selectSession,
    openRoutinePicker,
    closeRoutinePicker,
    openExercise,
    goBackOneLevel,
  } = useAppNavigation();

  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateIso());

  const loggingTarget =
    route.tab === 'today' && route.sessionId !== null && route.exerciseId !== null
      ? { sessionId: route.sessionId, exerciseId: route.exerciseId }
      : null;

  const renderSyncBadge = () => {
    switch (syncStatus) {
      case 'synced':
        return (
          <button
            type="button"
            className="sync-pill sync-pill--synced"
            onClick={() => goToTab('sync')}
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
            onClick={() => goToTab('sync')}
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
            onClick={() => goToTab('sync')}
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
            onClick={() => goToTab('sync')}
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
            onClick={() => goToTab('sync')}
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
          <span className="brand-title">Workout</span>
        </div>
        {renderSyncBadge()}
      </header>

      <main className={`main-content ${loggingTarget ? 'main-content--logger' : ''}`}>
        {loggingTarget ? (
          <SetLoggerView
            key={`${loggingTarget.sessionId}-${loggingTarget.exerciseId}`}
            sessionId={loggingTarget.sessionId}
            exerciseId={loggingTarget.exerciseId}
            onBack={goBackOneLevel}
          />
        ) : route.tab === 'today' ? (
          <TodayView
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            activeSessionId={route.sessionId}
            pickingRoutine={route.pickingRoutine}
            onSelectSession={(sessionId) => selectSession(sessionId)}
            onOpenRoutinePicker={openRoutinePicker}
            onCloseRoutinePicker={closeRoutinePicker}
            onOpenExerciseLogger={(sessionId, exerciseId, opts) =>
              openExercise(sessionId, exerciseId, opts)
            }
            onGoToRoutines={() => goToTab('routines')}
          />
        ) : route.tab === 'routines' ? (
          <RoutinesView />
        ) : route.tab === 'exercises' ? (
          <ExercisesView />
        ) : (
          <SettingsSyncView />
        )}
      </main>

      {!loggingTarget && (
        <BottomNav
          activeTab={route.tab}
          onChange={(tab) => goToTab(tab)}
        />
      )}
    </div>
  );
};

export function App() {
  return (
    <WorkoutStoreProvider>
      <NavigationProvider>
        <AppContent />
      </NavigationProvider>
    </WorkoutStoreProvider>
  );
}

export default App;
