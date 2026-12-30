import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  clearCachedGoogleAuth,
  createDefaultSyncConfig,
  createDefaultUnsynced,
  loadCachedGoogleAuth,
  loadLocalDatabase,
  loadSyncConfig,
  loadUnsyncedTracker,
  saveCachedGoogleAuth,
  saveLocalDatabase,
  saveSyncConfig,
  saveUnsyncedTracker,
  type CachedGoogleAuth,
} from '../db/indexedDb';
import {
  createWorkoutSpreadsheet,
  ensureSpreadsheetSchema,
  findExistingWorkoutSheet,
  GoogleAuthExpiredError,
  GoogleSheetsStorageAdapter,
  requestGoogleAccessToken,
} from '../db/googleSheetsAdapter';
import {
  computeTotalWeight,
  getLocalDateIso,
  getNextIntId,
  mergeAndRebaseSnapshots,
  parseSpreadsheetId,
} from '../domain/workoutLogic';
import {
  createEmptyDatabase,
  type Exercise,
  type Routine,
  type RoutineExercise,
  type SessionExercise,
  type SetLog,
  type SyncConfig,
  type UnsyncedTracker,
  type WorkoutDatabase,
  type WorkoutSession,
} from '../types/models';

export type SyncStatus = 'local' | 'synced' | 'syncing' | 'pending' | 'reconnect' | 'error';

export type NewExerciseInput = Omit<Exercise, 'exercise_id' | 'archived'>;
export type RoutineExerciseInput = { exercise_id: number; target_sets: number };
export type LogSetInput = {
  session_id: number;
  routine_id: number;
  exercise_id: number;
  workout_date: string;
  weight_entered: number | null;
  reps: number;
  to_failure: boolean;
  could_do_more: boolean;
  injury: boolean;
  started_at: string | null;
  ended_at: string | null;
  set_duration_sec: number | null;
  rest_duration_sec: number | null;
};

interface WorkoutStoreValue {
  db: WorkoutDatabase;
  loaded: boolean;
  syncConfig: SyncConfig;
  unsynced: UnsyncedTracker;
  syncStatus: SyncStatus;
  syncError: string | null;
  isGoogleConnected: boolean;

  // Exercises
  addExercise: (input: NewExerciseInput) => Exercise;
  updateExercise: (exercise: Exercise) => void;
  toggleArchiveExercise: (exerciseId: number) => void;

  // Routines
  addRoutine: (name: string, items: RoutineExerciseInput[]) => Routine;
  updateRoutine: (routineId: number, name: string, items: RoutineExerciseInput[]) => void;
  duplicateRoutine: (routineId: number) => Routine | null;
  toggleArchiveRoutine: (routineId: number) => void;

  // Sessions & Session Exercises
  startOrResumeSession: (workoutDate: string, routineId: number) => WorkoutSession;
  addAdhocExerciseToSession: (sessionId: number, exerciseId: number) => void;
  setSessionExerciseSkip: (
    sessionId: number,
    exerciseId: number,
    skipped: boolean,
    note?: string
  ) => void;
  completeSession: (sessionId: number) => void;

  // Sets
  logSet: (input: LogSetInput) => SetLog;
  updateSet: (
    setId: number,
    patch: Partial<
      Pick<SetLog, 'weight_entered' | 'reps' | 'to_failure' | 'could_do_more' | 'injury'>
    >
  ) => void;
  deleteSet: (setId: number) => void;

  // Sync & Portability
  updateSyncConfig: (patch: Partial<SyncConfig>) => void;
  connectGoogleAccount: (clientId?: string) => Promise<{ autoLinkedTitle: string | null }>;
  disconnectGoogleAccount: () => void;
  unlinkSheet: () => void;
  createAndLinkSheet: (title?: string) => Promise<void>;
  linkExistingSheet: (urlOrId: string) => Promise<void>;
  syncNow: () => Promise<void>;
  importDatabaseJson: (snapshot: WorkoutDatabase) => void;
}

const WorkoutStoreContext = createContext<WorkoutStoreValue | null>(null);

export const WorkoutStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<WorkoutDatabase>(createEmptyDatabase);
  const [loaded, setLoaded] = useState(false);
  const [unsynced, setUnsynced] = useState<UnsyncedTracker>(createDefaultUnsynced);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>(createDefaultSyncConfig);
  const [authSession, setAuthSession] = useState<CachedGoogleAuth | null>(() =>
    loadCachedGoogleAuth()
  );
  const accessToken = authSession?.accessToken ?? null;
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const dbRef = useRef(db);
  const unsyncedRef = useRef(unsynced);
  const syncConfigRef = useRef(syncConfig);
  const accessTokenRef = useRef(accessToken);
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const resyncRequestedRef = useRef(false);
  const lastSyncFinishedAtRef = useRef<number>(0);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    unsyncedRef.current = unsynced;
  }, [unsynced]);

  useEffect(() => {
    syncConfigRef.current = syncConfig;
  }, [syncConfig]);

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);

  // Automatically clear cached token once its 1-hour lifetime expires (timer + tab resume)
  useEffect(() => {
    if (!authSession) return;
    const expireToken = () => {
      clearCachedGoogleAuth();
      accessTokenRef.current = null;
      setAuthSession(null);
    };
    const remainingMs = Math.max(0, authSession.expiresAt - Date.now());
    const timeoutId = window.setTimeout(expireToken, remainingMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() >= authSession.expiresAt) {
        expireToken();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authSession]);

  const performSync = useCallback(
    async (explicitToken?: string, explicitSheetId?: string) => {
      const token = explicitToken ?? accessTokenRef.current;
      const sheetId = explicitSheetId ?? syncConfigRef.current.spreadsheetId;
      if (!token || !sheetId) return;

      if (syncInFlightRef.current) {
        resyncRequestedRef.current = true;
        return;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setSyncError(null);
      try {
        do {
          resyncRequestedRef.current = false;
          const activeToken = explicitToken ?? accessTokenRef.current;
          const activeSheetId = explicitSheetId ?? syncConfigRef.current.spreadsheetId;
          if (!activeToken || !activeSheetId) break;

          const adapter = new GoogleSheetsStorageAdapter(activeToken, activeSheetId);
          const remote = await adapter.pull();
          const merged = mergeAndRebaseSnapshots(dbRef.current, remote, unsyncedRef.current);
          await adapter.push(merged);

          const finishedAtIso = new Date().toISOString();
          const nextUnsynced: UnsyncedTracker = {
            exerciseIds: [],
            routineIds: [],
            sessionIds: [],
            setIds: [],
            dirty: false,
            lastSyncedAt: finishedAtIso,
          };

          dbRef.current = merged;
          unsyncedRef.current = nextUnsynced;
          lastSyncFinishedAtRef.current = Date.now();
          setDb(merged);
          setUnsynced(nextUnsynced);
          await Promise.all([saveLocalDatabase(merged), saveUnsyncedTracker(nextUnsynced)]);
        } while (resyncRequestedRef.current);
      } catch (err) {
        resyncRequestedRef.current = false;
        if (err instanceof GoogleAuthExpiredError) {
          clearCachedGoogleAuth();
          accessTokenRef.current = null;
          setAuthSession(null);
          setSyncError(null);
          return;
        }
        const message = err instanceof Error ? err.message : 'Sync failed';
        setSyncError(message);
        throw err;
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    Promise.all([loadLocalDatabase(), loadUnsyncedTracker(), loadSyncConfig()]).then(
      ([loadedDb, loadedUnsynced, loadedConfig]) => {
        if (!active) return;
        dbRef.current = loadedDb;
        unsyncedRef.current = loadedUnsynced;
        syncConfigRef.current = loadedConfig;
        setDb(loadedDb);
        setUnsynced(loadedUnsynced);
        setSyncConfig(loadedConfig);
        setLoaded(true);

        // If a cached Google token is still valid and online, pull remote edits & push pending changes
        const cached = loadCachedGoogleAuth();
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (cached && loadedConfig.spreadsheetId && loadedConfig.autoSync && isOnline) {
          performSync(cached.accessToken, loadedConfig.spreadsheetId).catch(() => {
            // Error captured in syncError state
          });
        }
      }
    );
    return () => {
      active = false;
    };
  }, [performSync]);

  // Auto-flush when network returns, flush immediately on backgrounding, and pull fresh data on resume
  useEffect(() => {
    const RESUME_PULL_INTERVAL_MS = 2 * 60 * 1000;

    const flushPendingNow = () => {
      if (!syncConfigRef.current.autoSync) return;
      const cached = loadCachedGoogleAuth();
      const token = accessTokenRef.current && cached ? accessTokenRef.current : null;
      if (!token || !syncConfigRef.current.spreadsheetId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      performSync(token, syncConfigRef.current.spreadsheetId).catch(() => {
        // Error captured in syncError state
      });
    };

    const handleOnline = () => {
      if (!syncConfigRef.current.autoSync) return;
      if (!accessTokenRef.current || !syncConfigRef.current.spreadsheetId) return;
      if (unsyncedRef.current.dirty || Date.now() - lastSyncFinishedAtRef.current >= RESUME_PULL_INTERVAL_MS) {
        flushPendingNow();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (syncTimerRef.current !== null || unsyncedRef.current.dirty) {
          flushPendingNow();
        }
      } else if (document.visibilityState === 'visible') {
        const isStale = Date.now() - lastSyncFinishedAtRef.current >= RESUME_PULL_INTERVAL_MS;
        if (unsyncedRef.current.dirty || isStale) {
          flushPendingNow();
        }
      }
    };

    const handlePageHide = () => {
      if (syncTimerRef.current !== null || unsyncedRef.current.dirty) {
        flushPendingNow();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [performSync]);

  const scheduleAutoSync = useCallback(() => {
    if (!syncConfigRef.current.autoSync) return;
    if (!accessTokenRef.current || !syncConfigRef.current.spreadsheetId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      performSync().catch(() => {
        // Error captured in syncError state
      });
    }, 1500);
  }, [performSync]);

  const commitMutation = useCallback(
    (
      updater: (prev: WorkoutDatabase) => WorkoutDatabase,
      newIds?: {
        exerciseId?: number;
        routineId?: number;
        sessionId?: number;
        setId?: number;
      }
    ) => {
      const nextDb = updater(dbRef.current);
      const prevUn = unsyncedRef.current;
      const nextUnsynced: UnsyncedTracker = {
        exerciseIds: newIds?.exerciseId
          ? [...new Set([...prevUn.exerciseIds, newIds.exerciseId])]
          : prevUn.exerciseIds,
        routineIds: newIds?.routineId
          ? [...new Set([...prevUn.routineIds, newIds.routineId])]
          : prevUn.routineIds,
        sessionIds: newIds?.sessionId
          ? [...new Set([...prevUn.sessionIds, newIds.sessionId])]
          : prevUn.sessionIds,
        setIds: newIds?.setId
          ? [...new Set([...prevUn.setIds, newIds.setId])]
          : prevUn.setIds,
        dirty: true,
        lastSyncedAt: prevUn.lastSyncedAt,
      };
      dbRef.current = nextDb;
      unsyncedRef.current = nextUnsynced;
      setDb(nextDb);
      setUnsynced(nextUnsynced);
      void saveLocalDatabase(nextDb);
      void saveUnsyncedTracker(nextUnsynced);
      scheduleAutoSync();
    },
    [scheduleAutoSync]
  );

  const addExercise = useCallback(
    (input: NewExerciseInput): Exercise => {
      const exercise_id = getNextIntId(dbRef.current.exercises.map((e) => e.exercise_id));
      const created: Exercise = {
        ...input,
        exercise_id,
        name: input.name.trim(),
        machine_id: input.machine_id.trim(),
        seat_height: input.seat_height.trim(),
        back_pad: input.back_pad.trim(),
        angle: input.angle.trim(),
        cable_height: input.cable_height.trim(),
        rack_height: input.rack_height.trim(),
        safety_height: input.safety_height.trim(),
        foot_pad: input.foot_pad.trim(),
        s1: input.s1.trim(),
        s2: input.s2.trim(),
        s3: input.s3.trim(),
        cue: input.cue.trim(),
        archived: false,
      };
      commitMutation(
        (prev) => ({
          ...prev,
          exercises: [...prev.exercises, created],
        }),
        { exerciseId: exercise_id }
      );
      return created;
    },
    [commitMutation]
  );

  const updateExercise = useCallback(
    (exercise: Exercise) => {
      commitMutation((prev) => ({
        ...prev,
        exercises: prev.exercises.map((e) =>
          e.exercise_id === exercise.exercise_id
            ? { ...exercise, name: exercise.name.trim(), machine_id: exercise.machine_id.trim() }
            : e
        ),
      }));
    },
    [commitMutation]
  );

  const toggleArchiveExercise = useCallback(
    (exerciseId: number) => {
      commitMutation((prev) => ({
        ...prev,
        exercises: prev.exercises.map((e) =>
          e.exercise_id === exerciseId ? { ...e, archived: !e.archived } : e
        ),
      }));
    },
    [commitMutation]
  );

  const addRoutine = useCallback(
    (name: string, items: RoutineExerciseInput[]): Routine => {
      const routine_id = getNextIntId(dbRef.current.routines.map((r) => r.routine_id));
      const created: Routine = {
        routine_id,
        name: name.trim(),
        archived: false,
      };
      const links: RoutineExercise[] = items.map((item, idx) => ({
        routine_id,
        exercise_id: item.exercise_id,
        sort_order: idx + 1,
        target_sets: Math.max(1, item.target_sets),
      }));
      commitMutation(
        (prev) => ({
          ...prev,
          routines: [...prev.routines, created],
          routineExercises: [...prev.routineExercises, ...links],
        }),
        { routineId: routine_id }
      );
      return created;
    },
    [commitMutation]
  );

  const updateRoutine = useCallback(
    (routineId: number, name: string, items: RoutineExerciseInput[]) => {
      const links: RoutineExercise[] = items.map((item, idx) => ({
        routine_id: routineId,
        exercise_id: item.exercise_id,
        sort_order: idx + 1,
        target_sets: Math.max(1, item.target_sets),
      }));
      commitMutation((prev) => ({
        ...prev,
        routines: prev.routines.map((r) =>
          r.routine_id === routineId ? { ...r, name: name.trim() } : r
        ),
        routineExercises: [
          ...prev.routineExercises.filter((re) => re.routine_id !== routineId),
          ...links,
        ],
      }));
    },
    [commitMutation]
  );

  const duplicateRoutine = useCallback(
    (routineId: number): Routine | null => {
      const source = dbRef.current.routines.find((r) => r.routine_id === routineId);
      if (!source) return null;
      const items = dbRef.current.routineExercises
        .filter((re) => re.routine_id === routineId)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((re) => ({ exercise_id: re.exercise_id, target_sets: re.target_sets }));
      return addRoutine(`${source.name} (Copy)`, items);
    },
    [addRoutine]
  );

  const toggleArchiveRoutine = useCallback(
    (routineId: number) => {
      commitMutation((prev) => ({
        ...prev,
        routines: prev.routines.map((r) =>
          r.routine_id === routineId ? { ...r, archived: !r.archived } : r
        ),
      }));
    },
    [commitMutation]
  );

  const startOrResumeSession = useCallback(
    (workoutDate: string, routineId: number): WorkoutSession => {
      const existing = dbRef.current.sessions.find(
        (s) => s.workout_date === workoutDate && s.routine_id === routineId
      );
      if (existing) return existing;

      const session_id = getNextIntId(dbRef.current.sessions.map((s) => s.session_id));
      const created: WorkoutSession = {
        session_id,
        workout_date: workoutDate || getLocalDateIso(),
        routine_id: routineId,
        started_at: new Date().toISOString(),
        completed_at: null,
        notes: '',
      };
      commitMutation(
        (prev) => ({
          ...prev,
          sessions: [...prev.sessions, created],
        }),
        { sessionId: session_id }
      );
      return created;
    },
    [commitMutation]
  );

  const addAdhocExerciseToSession = useCallback(
    (sessionId: number, exerciseId: number) => {
      commitMutation((prev) => {
        const exists = prev.sessionExercises.some(
          (se) => se.session_id === sessionId && se.exercise_id === exerciseId
        );
        if (exists) return prev;
        const entry: SessionExercise = {
          session_id: sessionId,
          exercise_id: exerciseId,
          source: 'adhoc',
          status: 'active',
          note: '',
        };
        return {
          ...prev,
          sessionExercises: [...prev.sessionExercises, entry],
        };
      });
    },
    [commitMutation]
  );

  const setSessionExerciseSkip = useCallback(
    (sessionId: number, exerciseId: number, skipped: boolean, note = '') => {
      commitMutation((prev) => {
        const existing = prev.sessionExercises.find(
          (se) => se.session_id === sessionId && se.exercise_id === exerciseId
        );
        const nextStatus = skipped ? 'skipped' : 'active';
        if (existing) {
          return {
            ...prev,
            sessionExercises: prev.sessionExercises.map((se) =>
              se.session_id === sessionId && se.exercise_id === exerciseId
                ? { ...se, status: nextStatus, note: skipped ? note.trim() : '' }
                : se
            ),
          };
        }
        const entry: SessionExercise = {
          session_id: sessionId,
          exercise_id: exerciseId,
          source: 'routine',
          status: nextStatus,
          note: skipped ? note.trim() : '',
        };
        return {
          ...prev,
          sessionExercises: [...prev.sessionExercises, entry],
        };
      });
    },
    [commitMutation]
  );

  const completeSession = useCallback(
    (sessionId: number) => {
      commitMutation((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.session_id === sessionId ? { ...s, completed_at: new Date().toISOString() } : s
        ),
      }));
    },
    [commitMutation]
  );

  const logSet = useCallback(
    (input: LogSetInput): SetLog => {
      const exercise = dbRef.current.exercises.find((e) => e.exercise_id === input.exercise_id);
      const weightMode = exercise?.weight_mode ?? 'total';
      const weightEntered = weightMode === 'bodyweight' ? null : input.weight_entered;
      const weightTotal = computeTotalWeight(weightEntered, weightMode);

      const existingSetsForEx = dbRef.current.sets.filter(
        (s) => s.session_id === input.session_id && s.exercise_id === input.exercise_id
      );
      const set_number = existingSetsForEx.length + 1;
      const set_id = getNextIntId(dbRef.current.sets.map((s) => s.set_id));
      const nowIso = new Date().toISOString();

      const isInjury = Boolean(input.injury);
      const isFailure = !isInjury && Boolean(input.to_failure);
      const isMore = !isInjury && !isFailure && Boolean(input.could_do_more);

      const created: SetLog = {
        set_id,
        session_id: input.session_id,
        workout_date: input.workout_date,
        routine_id: input.routine_id,
        exercise_id: input.exercise_id,
        set_number,
        weight_entered: weightEntered,
        weight_total: weightTotal,
        reps: Math.max(0, Math.round(input.reps)),
        to_failure: isFailure,
        could_do_more: isMore,
        injury: isInjury,
        started_at: input.started_at,
        ended_at: input.ended_at ?? nowIso,
        set_duration_sec: input.set_duration_sec,
        rest_duration_sec: input.rest_duration_sec,
        logged_at: nowIso,
      };

      commitMutation(
        (prev) => {
          // If exercise was previously marked skipped, flip it back to active
          const nextSessionExercises = prev.sessionExercises.map((se) =>
            se.session_id === input.session_id &&
            se.exercise_id === input.exercise_id &&
            se.status === 'skipped'
              ? { ...se, status: 'active' as const, note: '' }
              : se
          );
          return {
            ...prev,
            sessionExercises: nextSessionExercises,
            sets: [...prev.sets, created],
          };
        },
        { setId: set_id }
      );
      return created;
    },
    [commitMutation]
  );

  const updateSet = useCallback(
    (
      setId: number,
      patch: Partial<
        Pick<SetLog, 'weight_entered' | 'reps' | 'to_failure' | 'could_do_more' | 'injury'>
      >
    ) => {
      commitMutation((prev) => ({
        ...prev,
        sets: prev.sets.map((s) => {
          if (s.set_id !== setId) return s;
          const ex = prev.exercises.find((e) => e.exercise_id === s.exercise_id);
          const weightMode = ex?.weight_mode ?? 'total';
          const nextWeight =
            patch.weight_entered !== undefined
              ? weightMode === 'bodyweight'
                ? null
                : patch.weight_entered
              : s.weight_entered;

          let nextInjury = patch.injury !== undefined ? Boolean(patch.injury) : Boolean(s.injury);
          let nextToFailure =
            patch.to_failure !== undefined ? Boolean(patch.to_failure) : Boolean(s.to_failure);
          let nextCouldDoMore =
            patch.could_do_more !== undefined
              ? Boolean(patch.could_do_more)
              : Boolean(s.could_do_more);

          if (patch.injury === true) {
            nextInjury = true;
            nextToFailure = false;
            nextCouldDoMore = false;
          } else if (patch.to_failure === true) {
            nextToFailure = true;
            nextCouldDoMore = false;
            nextInjury = false;
          } else if (patch.could_do_more === true) {
            nextCouldDoMore = true;
            nextToFailure = false;
            nextInjury = false;
          } else if (nextInjury) {
            nextToFailure = false;
            nextCouldDoMore = false;
          } else if (nextToFailure) {
            nextCouldDoMore = false;
          }

          return {
            ...s,
            weight_entered: nextWeight,
            weight_total: computeTotalWeight(nextWeight, weightMode),
            reps: patch.reps !== undefined ? Math.max(0, Math.round(patch.reps)) : s.reps,
            to_failure: nextToFailure,
            could_do_more: nextCouldDoMore,
            injury: nextInjury,
          };
        }),
      }));
    },
    [commitMutation]
  );

  const deleteSet = useCallback(
    (setId: number) => {
      commitMutation((prev) => {
        const target = prev.sets.find((s) => s.set_id === setId);
        if (!target) return prev;
        const remaining = prev.sets.filter((s) => s.set_id !== setId);
        // Renumber remaining sets for that exercise in that session cleanly
        let counter = 1;
        const renumbered = remaining.map((s) => {
          if (s.session_id === target.session_id && s.exercise_id === target.exercise_id) {
            return { ...s, set_number: counter++ };
          }
          return s;
        });
        return {
          ...prev,
          sets: renumbered,
        };
      });
    },
    [commitMutation]
  );

  const updateSyncConfig = useCallback((patch: Partial<SyncConfig>) => {
    const next = { ...syncConfigRef.current, ...patch };
    syncConfigRef.current = next;
    setSyncConfig(next);
    void saveSyncConfig(next);
  }, []);

  const connectGoogleAccount = useCallback(
    async (clientIdOverride?: string): Promise<{ autoLinkedTitle: string | null }> => {
      const clientId = (clientIdOverride ?? syncConfigRef.current.googleClientId).trim();
      setSyncError(null);
      const savedEmail = syncConfigRef.current.userEmail.trim();
      const { accessToken: token, expiresAt, email } = await requestGoogleAccessToken(clientId, {
        hint: savedEmail || undefined,
        selectAccount: !savedEmail,
      });
      const cached: CachedGoogleAuth = { accessToken: token, expiresAt };
      saveCachedGoogleAuth(cached);
      accessTokenRef.current = token;
      setAuthSession(cached);
      updateSyncConfig({
        googleClientId: clientId,
        userEmail: email || savedEmail,
      });

      if (syncConfigRef.current.spreadsheetId) {
        await performSync(token, syncConfigRef.current.spreadsheetId);
        return { autoLinkedTitle: syncConfigRef.current.spreadsheetTitle || 'Workout Sheet' };
      }

      // Cross-device auto-discovery: find an existing Workout sheet created by this app
      const discovered = await findExistingWorkoutSheet(token);
      if (discovered) {
        await ensureSpreadsheetSchema(token, discovered.spreadsheetId);
        updateSyncConfig({
          spreadsheetId: discovered.spreadsheetId,
          spreadsheetUrl: discovered.spreadsheetUrl,
          spreadsheetTitle: discovered.title,
        });
        await performSync(token, discovered.spreadsheetId);
        return { autoLinkedTitle: discovered.title };
      }

      return { autoLinkedTitle: null };
    },
    [performSync, updateSyncConfig]
  );

  const disconnectGoogleAccount = useCallback(() => {
    clearCachedGoogleAuth();
    accessTokenRef.current = null;
    setAuthSession(null);
    updateSyncConfig({
      userEmail: '',
      spreadsheetId: '',
      spreadsheetUrl: '',
      spreadsheetTitle: '',
    });
    setSyncError(null);
  }, [updateSyncConfig]);

  const unlinkSheet = useCallback(() => {
    updateSyncConfig({
      spreadsheetId: '',
      spreadsheetUrl: '',
      spreadsheetTitle: '',
    });
    setSyncError(null);
  }, [updateSyncConfig]);

  const createAndLinkSheet = useCallback(
    async (title = 'Workout Tracker') => {
      const token = accessTokenRef.current;
      if (!token) throw new Error('Connect your Google account first.');
      setIsSyncing(true);
      setSyncError(null);
      try {
        const meta = await createWorkoutSpreadsheet(token, title);
        updateSyncConfig({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetUrl: meta.spreadsheetUrl,
          spreadsheetTitle: meta.title,
        });
        await performSync(token, meta.spreadsheetId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create spreadsheet';
        setSyncError(msg);
        throw err;
      } finally {
        setIsSyncing(false);
      }
    },
    [performSync, updateSyncConfig]
  );

  const linkExistingSheet = useCallback(
    async (urlOrId: string) => {
      const token = accessTokenRef.current;
      if (!token) throw new Error('Connect your Google account first.');
      const sheetId = parseSpreadsheetId(urlOrId);
      if (!sheetId) throw new Error('Enter a valid Google Sheets URL or Spreadsheet ID.');
      setIsSyncing(true);
      setSyncError(null);
      try {
        const meta = await ensureSpreadsheetSchema(token, sheetId);
        updateSyncConfig({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetUrl: meta.spreadsheetUrl,
          spreadsheetTitle: meta.title,
        });
        await performSync(token, meta.spreadsheetId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to link spreadsheet';
        setSyncError(msg);
        throw err;
      } finally {
        setIsSyncing(false);
      }
    },
    [performSync, updateSyncConfig]
  );

  const importDatabaseJson = useCallback(
    (snapshot: WorkoutDatabase) => {
      commitMutation(() => snapshot);
    },
    [commitMutation]
  );

  let syncStatus: SyncStatus = 'local';
  if (syncError) {
    syncStatus = 'error';
  } else if (isSyncing) {
    syncStatus = 'syncing';
  } else if (syncConfig.spreadsheetId && accessToken) {
    syncStatus = unsynced.dirty ? 'pending' : 'synced';
  } else if (syncConfig.spreadsheetId && unsynced.dirty) {
    syncStatus = 'pending';
  } else if (syncConfig.spreadsheetId) {
    syncStatus = 'reconnect';
  }

  return (
    <WorkoutStoreContext.Provider
      value={{
        db,
        loaded,
        syncConfig,
        unsynced,
        syncStatus,
        syncError,
        isGoogleConnected: Boolean(accessToken),
        addExercise,
        updateExercise,
        toggleArchiveExercise,
        addRoutine,
        updateRoutine,
        duplicateRoutine,
        toggleArchiveRoutine,
        startOrResumeSession,
        addAdhocExerciseToSession,
        setSessionExerciseSkip,
        completeSession,
        logSet,
        updateSet,
        deleteSet,
        updateSyncConfig,
        connectGoogleAccount,
        disconnectGoogleAccount,
        unlinkSheet,
        createAndLinkSheet,
        linkExistingSheet,
        syncNow: () => performSync(),
        importDatabaseJson,
      }}
    >
      {children}
    </WorkoutStoreContext.Provider>
  );
};

export function useWorkoutStore(): WorkoutStoreValue {
  const ctx = useContext(WorkoutStoreContext);
  if (!ctx) throw new Error('useWorkoutStore must be used within WorkoutStoreProvider');
  return ctx;
}
