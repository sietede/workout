import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Cloud,
  CloudOff,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { ExerciseAnalyticsView } from './components/ExerciseAnalyticsView';
import { ExercisesView } from './components/ExercisesView';
import { RoutineAnalyticsView } from './components/RoutineAnalyticsView';
import { RoutinesView } from './components/RoutinesView';
import { SetLoggerView } from './components/SetLoggerView';
import { SettingsSyncView } from './components/SettingsSyncView';
import { TodayView } from './components/TodayView';
import { getLocalDateIso, hasSetupInfo } from './domain/workoutLogic';
import { NavigationProvider, useAppNavigation } from './hooks/useAppNavigation';
import { useWorkoutStore, WorkoutStoreProvider } from './hooks/useWorkoutStore';
import { WEIGHT_MODE_LABELS } from './types/models';

const AppContent: React.FC = () => {
  const { db, loaded, syncStatus, syncConfig, isGoogleConnected, connectGoogleAccount } =
    useWorkoutStore();
  const {
    route,
    goToTab,
    selectSession,
    openRoutinePicker,
    closeRoutinePicker,
    openExercise,
    openExerciseAnalytics,
    openRoutineAnalytics,
    goBackOneLevel,
  } = useAppNavigation();

  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateIso());
  const [setupExpandedByKey, setSetupExpandedByKey] = useState<Record<string, boolean>>({});
  const [reconnecting, setReconnecting] = useState(false);

  const loggingTarget = useMemo(
    () =>
      route.tab === 'today' &&
      !route.analytics &&
      route.sessionId !== null &&
      route.exerciseId !== null
        ? { sessionId: route.sessionId, exerciseId: route.exerciseId }
        : null,
    [route.analytics, route.exerciseId, route.sessionId, route.tab]
  );

  const analyticsTarget = useMemo(() => {
    if (!route.analytics) return null;
    if (route.tab === 'today' && route.sessionId !== null && route.exerciseId !== null) {
      const session = db.sessions.find((s) => s.session_id === route.sessionId);
      return {
        kind: 'exercise' as const,
        exerciseId: route.exerciseId,
        initialRoutineId: session?.routine_id ?? null,
        fromLogger: true,
      };
    }
    if (route.tab === 'routines' && route.routineId !== null && route.exerciseId !== null) {
      return {
        kind: 'exercise' as const,
        exerciseId: route.exerciseId,
        initialRoutineId: route.routineId,
        fromLogger: false,
      };
    }
    if (route.tab === 'routines' && route.routineId !== null) {
      return {
        kind: 'routine' as const,
        routineId: route.routineId,
        fromLogger: false,
      };
    }
    if (route.tab === 'exercises' && route.exerciseId !== null) {
      return {
        kind: 'exercise' as const,
        exerciseId: route.exerciseId,
        initialRoutineId: null,
        fromLogger: false,
      };
    }
    return null;
  }, [db.sessions, route.analytics, route.exerciseId, route.routineId, route.sessionId, route.tab]);

  const analyticsHeaderMeta = useMemo(() => {
    if (!analyticsTarget) return null;
    if (analyticsTarget.kind === 'routine') {
      const routine = db.routines.find((r) => r.routine_id === analyticsTarget.routineId);
      return {
        title: routine?.name ?? 'Routine Analytics',
        subtitle: 'Routine Analytics · Routine-only progress',
      };
    }
    const exercise = db.exercises.find((e) => e.exercise_id === analyticsTarget.exerciseId);
    const parts = ['Progress'];
    if (exercise?.machine_id) parts.push(`#${exercise.machine_id}`);
    if (exercise && exercise.weight_mode !== 'total') {
      parts.push(WEIGHT_MODE_LABELS[exercise.weight_mode].badge);
    }
    return {
      title: exercise?.name ?? 'Exercise Analytics',
      subtitle: parts.join(' · '),
    };
  }, [analyticsTarget, db.exercises, db.routines]);

  const loggerKey = loggingTarget
    ? `${loggingTarget.sessionId}-${loggingTarget.exerciseId}`
    : null;

  const activeLoggerMeta = useMemo(() => {
    if (!loggingTarget) return null;
    const session = db.sessions.find((s) => s.session_id === loggingTarget.sessionId);
    const exercise = db.exercises.find((e) => e.exercise_id === loggingTarget.exerciseId);
    const routine = session
      ? db.routines.find((r) => r.routine_id === session.routine_id)
      : undefined;
    const todaySetsCount = db.sets.filter(
      (s) => s.session_id === loggingTarget.sessionId && s.exercise_id === loggingTarget.exerciseId
    ).length;
    return {
      session,
      exercise,
      routine,
      todaySetsCount,
      exerciseHasSetup: exercise ? hasSetupInfo(exercise) : false,
    };
  }, [db.exercises, db.routines, db.sessions, db.sets, loggingTarget]);

  const isSetupExpanded =
    loggerKey && activeLoggerMeta
      ? (setupExpandedByKey[loggerKey] ??
        (activeLoggerMeta.exerciseHasSetup && activeLoggerMeta.todaySetsCount === 0))
      : false;

  const setSetupExpanded = (next: boolean) => {
    if (!loggerKey) return;
    setSetupExpandedByKey((prev) => ({ ...prev, [loggerKey]: next }));
  };

  const showTopBackButton =
    loggingTarget !== null ||
    analyticsTarget !== null ||
    route.pickingRoutine ||
    route.tab !== 'today';

  const topBackLabel = loggingTarget
    ? `Back to ${activeLoggerMeta?.routine?.name ?? 'routine'}`
    : analyticsTarget
      ? analyticsTarget.fromLogger
        ? 'Back to set logger'
        : route.tab === 'routines'
          ? 'Back to Routines'
          : 'Back to Exercises'
      : route.pickingRoutine
        ? 'Back to session'
        : 'Back to Workout';

  const handleQuickReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      await connectGoogleAccount();
    } catch {
      // If renewal fails or is cancelled, navigate to Sync tab only if not already there
    } finally {
      setReconnecting(false);
    }
  };

  const renderSyncBadge = () => {
    if (reconnecting) {
      return (
        <button
          type="button"
          className="sync-pill sync-pill--syncing"
          disabled
        >
          <RefreshCw size={13} />
          Connecting…
        </button>
      );
    }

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
      case 'pending': {
        const needsReconnect = Boolean(syncConfig.spreadsheetId) && !isGoogleConnected;
        return (
          <button
            id="top-sync-pill"
            type="button"
            className="sync-pill sync-pill--pending"
            title={
              needsReconnect
                ? 'Tap to reconnect Google and sync pending workouts'
                : 'Pending sync to Google Sheets'
            }
            onClick={needsReconnect ? () => void handleQuickReconnect() : () => goToTab('sync')}
          >
            <RefreshCw size={13} />
            {needsReconnect ? 'Sync · Reconnect' : 'Pending'}
          </button>
        );
      }
      case 'reconnect':
        return (
          <button
            id="top-sync-pill"
            type="button"
            className="sync-pill sync-pill--pending"
            title="Google token expired after 1 hour — tap to reconnect in 1 tap"
            onClick={() => void handleQuickReconnect()}
          >
            <RefreshCw size={13} />
            Reconnect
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

  const hideBottomNav = loggingTarget !== null || Boolean(analyticsTarget?.fromLogger);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          {showTopBackButton ? (
            <button
              id="top-back-btn"
              type="button"
              className="btn--icon"
              aria-label={topBackLabel}
              title={topBackLabel}
              onClick={goBackOneLevel}
            >
              <ChevronLeft size={20} />
            </button>
          ) : (
            <img src="./icon.svg" alt="" className="brand-logo" />
          )}

          {loggingTarget && activeLoggerMeta?.exercise ? (
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">{activeLoggerMeta.exercise.name}</div>
              <div className="topbar-subtitle">
                {activeLoggerMeta.routine?.name ?? 'Workout'}
                {activeLoggerMeta.exercise.weight_mode !== 'total' &&
                  ` · ${WEIGHT_MODE_LABELS[activeLoggerMeta.exercise.weight_mode].badge}`}
              </div>
            </div>
          ) : analyticsHeaderMeta ? (
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">{analyticsHeaderMeta.title}</div>
              <div className="topbar-subtitle">{analyticsHeaderMeta.subtitle}</div>
            </div>
          ) : (
            <span className="brand-title">Workout</span>
          )}
        </div>

        {loggingTarget && activeLoggerMeta?.exercise ? (
          activeLoggerMeta.exerciseHasSetup ? (
            <button
              id="toggle-setup-btn"
              type="button"
              className="settings-pill-btn"
              aria-expanded={isSetupExpanded}
              onClick={() => setSetupExpanded(!isSetupExpanded)}
            >
              <Settings2 size={14} color="var(--accent-amber)" />
              {activeLoggerMeta.exercise.machine_id
                ? `#${activeLoggerMeta.exercise.machine_id}`
                : 'Setup'}
              {isSetupExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          ) : null
        ) : (
          renderSyncBadge()
        )}
      </header>

      <main className={`main-content ${loggingTarget ? 'main-content--logger' : ''}`}>
        {loggingTarget ? (
          <SetLoggerView
            key={`${loggingTarget.sessionId}-${loggingTarget.exerciseId}`}
            sessionId={loggingTarget.sessionId}
            exerciseId={loggingTarget.exerciseId}
            setupExpanded={isSetupExpanded}
            onSetSetupExpanded={setSetupExpanded}
            onOpenAnalytics={() =>
              openExerciseAnalytics(loggingTarget.exerciseId, {
                fromSessionId: loggingTarget.sessionId,
              })
            }
            onBack={goBackOneLevel}
          />
        ) : analyticsTarget?.kind === 'exercise' ? (
          <ExerciseAnalyticsView
            key={`ex-analytics-${analyticsTarget.exerciseId}-${analyticsTarget.initialRoutineId ?? 'all'}`}
            exerciseId={analyticsTarget.exerciseId}
            initialRoutineId={analyticsTarget.initialRoutineId}
            onBack={goBackOneLevel}
          />
        ) : analyticsTarget?.kind === 'routine' ? (
          <RoutineAnalyticsView
            key={`rt-analytics-${analyticsTarget.routineId}`}
            routineId={analyticsTarget.routineId}
            onSelectExercise={(exerciseId) =>
              openExerciseAnalytics(exerciseId, { routineId: analyticsTarget.routineId })
            }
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
          <RoutinesView
            onOpenRoutineAnalytics={openRoutineAnalytics}
            onOpenExerciseAnalytics={(exerciseId, routineId) =>
              openExerciseAnalytics(exerciseId, { routineId })
            }
          />
        ) : route.tab === 'exercises' ? (
          <ExercisesView
            onOpenExerciseAnalytics={(exerciseId) => openExerciseAnalytics(exerciseId)}
          />
        ) : (
          <SettingsSyncView />
        )}
      </main>

      {!hideBottomNav && (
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
