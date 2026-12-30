import {
  type ConfiguredSetting,
  type EffortFlag,
  type Exercise,
  KNOWN_SETTING_FIELDS,
  type Routine,
  type SessionExercise,
  type SetLog,
  type UnsyncedTracker,
  type WeightMode,
  type WorkoutDatabase,
  type WorkoutSession,
} from '../types/models';

export function getLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDurationClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCompactDuration(totalSeconds: number | null): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) {
    return '';
  }
  const clamped = Math.max(0, Math.round(totalSeconds));
  if (clamped < 60) return `${clamped}s`;
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}

export function computeTotalWeight(
  weightEntered: number | null,
  weightMode: WeightMode
): number | null {
  if (weightMode === 'bodyweight' || weightEntered === null || Number.isNaN(weightEntered)) {
    return null;
  }
  const multiplier = weightMode === 'half_bar' || weightMode === 'per_hand' ? 2 : 1;
  return Math.round(weightEntered * multiplier * 100) / 100;
}

export function getExerciseConfiguredSettings(exercise: Exercise): ConfiguredSetting[] {
  const result: ConfiguredSetting[] = [];
  for (const field of KNOWN_SETTING_FIELDS) {
    const val = (exercise[field.key] ?? '').trim();
    if (val) {
      result.push({
        key: field.key,
        label: field.shortLabel,
        value: val,
      });
    }
  }
  return result;
}

export function hasSetupInfo(exercise: Exercise): boolean {
  return (
    exercise.machine_id.trim().length > 0 ||
    exercise.cue.trim().length > 0 ||
    getExerciseConfiguredSettings(exercise).length > 0
  );
}

export interface ExerciseSetsSummary {
  sets: SetLog[];
  maxWeight: number | null;
  repsAtMaxWeight: number;
  maxReps: number;
  effortHint: EffortFlag;
  failureCount: number;
  moreCount: number;
  injuryCount: number;
  hadInjury: boolean;
}

export interface LastSessionExerciseSummary extends ExerciseSetsSummary {
  sessionId: number;
  workoutDate: string;
}

/**
 * Summarizes a list of logged sets for a single exercise within one session:
 * max weight, reps at max weight, max reps, effort hint (Easy / Failure), and injury flag.
 */
export function summarizeExerciseSets(sets: SetLog[]): ExerciseSetsSummary | null {
  if (sets.length === 0) return null;

  const orderedSets = [...sets].sort(
    (a, b) => a.set_number - b.set_number || a.set_id - b.set_id
  );

  let maxWeight: number | null = null;
  let repsAtMaxWeight = orderedSets[0]?.reps ?? 10;
  let maxReps = 0;

  for (const s of orderedSets) {
    if (s.reps > maxReps) maxReps = s.reps;
    if (s.weight_entered !== null) {
      if (maxWeight === null || s.weight_entered > maxWeight) {
        maxWeight = s.weight_entered;
        repsAtMaxWeight = s.reps;
      } else if (s.weight_entered === maxWeight && s.reps > repsAtMaxWeight) {
        repsAtMaxWeight = s.reps;
      }
    }
  }

  const failureCount = orderedSets.filter((s) => s.to_failure).length;
  const moreCount = orderedSets.filter((s) => s.could_do_more).length;
  const injuryCount = orderedSets.filter((s) => s.injury).length;

  let effortHint: EffortFlag = null;
  if (failureCount > 0 && moreCount === 0) {
    effortHint = 'failure';
  } else if (moreCount > 0 && failureCount === 0) {
    effortHint = 'more';
  } else if (failureCount > 0 && moreCount > 0) {
    const lastFlagged = [...orderedSets].reverse().find((s) => s.to_failure || s.could_do_more);
    effortHint = lastFlagged?.to_failure ? 'failure' : 'more';
  }

  return {
    sets: orderedSets,
    maxWeight,
    repsAtMaxWeight,
    maxReps,
    effortHint,
    failureCount,
    moreCount,
    injuryCount,
    hadInjury: injuryCount > 0,
  };
}

/**
 * Finds the most recent prior session of the SAME routine where this exercise was logged,
 * returning max weight, reps at max weight, full set list, and an effort hint badge.
 */
export function getLastRoutineExerciseSummary(
  exerciseId: number,
  routineId: number,
  currentSessionId: number | null,
  sessions: WorkoutSession[],
  sets: SetLog[]
): LastSessionExerciseSummary | null {
  const routineSessionIds = new Set(
    sessions
      .filter((s) => s.routine_id === routineId && s.session_id !== currentSessionId)
      .map((s) => s.session_id)
  );

  // Group qualifying sets by session_id
  const setsBySession = new Map<number, SetLog[]>();
  for (const set of sets) {
    if (set.exercise_id !== exerciseId) continue;
    if (set.session_id === currentSessionId) continue;
    // Match either by session table routine_id or denormalized set.routine_id
    if (set.routine_id !== routineId && !routineSessionIds.has(set.session_id)) continue;
    const list = setsBySession.get(set.session_id) ?? [];
    list.push(set);
    setsBySession.set(set.session_id, list);
  }

  if (setsBySession.size === 0) return null;

  const sessionMap = new Map(sessions.map((s) => [s.session_id, s]));

  // Pick the most recent session by workout_date, then started_at, then session_id
  let latestSessionId: number | null = null;
  let latestSortKey = '';

  for (const [sessionId, sessionSets] of setsBySession.entries()) {
    const session = sessionMap.get(sessionId);
    const dateStr = session?.workout_date ?? sessionSets[0].workout_date ?? '';
    const timeStr = session?.started_at ?? sessionSets[0].logged_at ?? '';
    const sortKey = `${dateStr}|${timeStr}|${String(sessionId).padStart(10, '0')}`;
    if (latestSessionId === null || sortKey > latestSortKey) {
      latestSessionId = sessionId;
      latestSortKey = sortKey;
    }
  }

  if (latestSessionId === null) return null;

  const summary = summarizeExerciseSets(setsBySession.get(latestSessionId) ?? []);
  if (!summary) return null;

  const workoutDate =
    sessionMap.get(latestSessionId)?.workout_date ?? summary.sets[0]?.workout_date ?? '';

  return {
    sessionId: latestSessionId,
    workoutDate,
    ...summary,
  };
}

export interface SetPrefill {
  weight: number | null;
  reps: number;
  source: 'today_previous_set' | 'last_session_max' | 'default';
}

/**
 * Computes initial weight & reps for the next set:
 * - Sets 2+ today: pre-populate from the immediately preceding set logged today.
 * - Set 1 today: pre-populate from the MAX weight (and its reps) in the last session of the same routine
 *   (or max reps for bodyweight/reps-only exercises).
 */
export function getNextSetPrefill(
  exercise: Exercise,
  routineId: number,
  currentSessionId: number,
  todaySetsForExercise: SetLog[],
  sessions: WorkoutSession[],
  allSets: SetLog[]
): SetPrefill {
  const isBodyweight = exercise.weight_mode === 'bodyweight';

  if (todaySetsForExercise.length > 0) {
    const orderedToday = [...todaySetsForExercise].sort(
      (a, b) => a.set_number - b.set_number || a.set_id - b.set_id
    );
    const prev = orderedToday[orderedToday.length - 1];
    return {
      weight: isBodyweight ? null : prev.weight_entered,
      reps: prev.reps,
      source: 'today_previous_set',
    };
  }

  const lastSummary = getLastRoutineExerciseSummary(
    exercise.exercise_id,
    routineId,
    currentSessionId,
    sessions,
    allSets
  );

  if (lastSummary) {
    if (isBodyweight) {
      return {
        weight: null,
        reps: lastSummary.maxReps || 10,
        source: 'last_session_max',
      };
    }
    return {
      weight: lastSummary.maxWeight ?? 0,
      reps: lastSummary.repsAtMaxWeight || 10,
      source: 'last_session_max',
    };
  }

  return {
    weight: isBodyweight ? null : 0,
    reps: 10,
    source: 'default',
  };
}

export interface LastSessionSkipInfo {
  sessionId: number;
  workoutDate: string;
  note: string;
}

/**
 * Checks whether this exercise was skipped in the most recent prior session of the SAME routine
 * (e.g. skipped due to Injury), so the user sees why it wasn't performed last time while still
 * pre-filling weights from the last completed session.
 */
export function getLastRoutineExerciseSkip(
  exerciseId: number,
  routineId: number,
  currentSessionId: number | null,
  sessions: WorkoutSession[],
  sessionExercises: SessionExercise[]
): LastSessionSkipInfo | null {
  const priorSessions = sessions
    .filter((s) => s.routine_id === routineId && s.session_id !== currentSessionId)
    .sort((a, b) => {
      const ka = `${a.workout_date}|${a.started_at}|${String(a.session_id).padStart(10, '0')}`;
      const kb = `${b.workout_date}|${b.started_at}|${String(b.session_id).padStart(10, '0')}`;
      return kb.localeCompare(ka);
    });

  if (priorSessions.length === 0) return null;
  const latestSession = priorSessions[0];
  const skipped = sessionExercises.find(
    (se) =>
      se.session_id === latestSession.session_id &&
      se.exercise_id === exerciseId &&
      se.status === 'skipped'
  );
  if (!skipped) return null;

  return {
    sessionId: latestSession.session_id,
    workoutDate: latestSession.workout_date,
    note: skipped.note,
  };
}

export interface SessionExerciseItem {
  exercise: Exercise;
  source: 'routine' | 'adhoc';
  sortOrder: number;
  targetSets: number;
  completedSets: number;
  status: 'active' | 'completed' | 'skipped';
  note: string;
  todaySummary: ExerciseSetsSummary | null;
}

/**
 * Finds the first incomplete, non-skipped exercise in the routine's preferred order
 * so the checklist can highlight "Up Next" even when exercises are done out of order.
 */
export function getUpNextExerciseId(items: SessionExerciseItem[]): number | null {
  const next = items.find(
    (item) => item.status !== 'skipped' && item.completedSets < item.targetSets
  );
  return next ? next.exercise.exercise_id : null;
}

export function getNextIntId(ids: number[]): number {
  let max = 0;
  for (const id of ids) {
    if (Number.isInteger(id) && id > max) max = id;
  }
  return max + 1;
}

/**
 * Merges a local database snapshot with a remote snapshot (e.g., from Google Sheets),
 * rebasing any locally created unsynced integer IDs if they collide with remote IDs,
 * and cascading those rebased IDs across all foreign keys.
 */
export function mergeAndRebaseSnapshots(
  local: WorkoutDatabase,
  remote: WorkoutDatabase,
  unsynced: UnsyncedTracker
): WorkoutDatabase {
  const unsyncedEx = new Set(unsynced.exerciseIds);
  const unsyncedRt = new Set(unsynced.routineIds);
  const unsyncedSess = new Set(unsynced.sessionIds);
  const unsyncedSet = new Set(unsynced.setIds);

  const remoteExIds = new Set(remote.exercises.map((e) => e.exercise_id));
  const remoteRtIds = new Set(remote.routines.map((r) => r.routine_id));
  const remoteSessIds = new Set(remote.sessions.map((s) => s.session_id));
  const remoteSetIds = new Set(remote.sets.map((s) => s.set_id));

  let nextExId = getNextIntId([
    ...remote.exercises.map((e) => e.exercise_id),
    ...local.exercises.map((e) => e.exercise_id),
  ]);
  let nextRtId = getNextIntId([
    ...remote.routines.map((r) => r.routine_id),
    ...local.routines.map((r) => r.routine_id),
  ]);
  let nextSessId = getNextIntId([
    ...remote.sessions.map((s) => s.session_id),
    ...local.sessions.map((s) => s.session_id),
  ]);
  let nextSetId = getNextIntId([
    ...remote.sets.map((s) => s.set_id),
    ...local.sets.map((s) => s.set_id),
  ]);

  const exMap = new Map<number, number>();
  const rtMap = new Map<number, number>();
  const sessMap = new Map<number, number>();
  const setMap = new Map<number, number>();

  for (const id of unsyncedEx) {
    if (remoteExIds.has(id)) {
      exMap.set(id, nextExId++);
    }
  }
  for (const id of unsyncedRt) {
    if (remoteRtIds.has(id)) {
      rtMap.set(id, nextRtId++);
    }
  }
  for (const id of unsyncedSess) {
    if (remoteSessIds.has(id)) {
      sessMap.set(id, nextSessId++);
    }
  }
  for (const id of unsyncedSet) {
    if (remoteSetIds.has(id)) {
      setMap.set(id, nextSetId++);
    }
  }

  const mapEx = (id: number) => exMap.get(id) ?? id;
  const mapRt = (id: number) => rtMap.get(id) ?? id;
  const mapSess = (id: number) => sessMap.get(id) ?? id;
  const mapSet = (id: number) => setMap.get(id) ?? id;

  // Remap local records first
  const remappedLocalExercises = local.exercises.map((e) => ({
    ...e,
    exercise_id: mapEx(e.exercise_id),
  }));
  const remappedLocalRoutines = local.routines.map((r) => ({
    ...r,
    routine_id: mapRt(r.routine_id),
  }));
  const remappedLocalRoutineExercises = local.routineExercises.map((re) => ({
    ...re,
    routine_id: mapRt(re.routine_id),
    exercise_id: mapEx(re.exercise_id),
  }));
  const remappedLocalSessions = local.sessions.map((s) => ({
    ...s,
    session_id: mapSess(s.session_id),
    routine_id: mapRt(s.routine_id),
  }));
  const remappedLocalSessionExercises = local.sessionExercises.map((se) => ({
    ...se,
    session_id: mapSess(se.session_id),
    exercise_id: mapEx(se.exercise_id),
  }));
  const remappedLocalSets = local.sets.map((s) => ({
    ...s,
    set_id: mapSet(s.set_id),
    session_id: mapSess(s.session_id),
    routine_id: mapRt(s.routine_id),
    exercise_id: mapEx(s.exercise_id),
  }));

  // Merge by PK (local wins for same non-colliding ID because local reflects user's latest edits)
  const mergeById = <T, K>(remoteArr: T[], localArr: T[], getKey: (item: T) => K): T[] => {
    const map = new Map<K, T>();
    for (const item of remoteArr) map.set(getKey(item), item);
    for (const item of localArr) map.set(getKey(item), item);
    return Array.from(map.values());
  };

  return {
    exercises: mergeById(remote.exercises, remappedLocalExercises, (e) => e.exercise_id).sort(
      (a, b) => a.exercise_id - b.exercise_id
    ),
    routines: mergeById(remote.routines, remappedLocalRoutines, (r) => r.routine_id).sort(
      (a, b) => a.routine_id - b.routine_id
    ),
    routineExercises: mergeById(
      remote.routineExercises,
      remappedLocalRoutineExercises,
      (re) => `${re.routine_id}:${re.exercise_id}`
    ).sort((a, b) => a.routine_id - b.routine_id || a.sort_order - b.sort_order),
    sessions: mergeById(remote.sessions, remappedLocalSessions, (s) => s.session_id).sort(
      (a, b) => a.session_id - b.session_id
    ),
    sessionExercises: mergeById(
      remote.sessionExercises,
      remappedLocalSessionExercises,
      (se) => `${se.session_id}:${se.exercise_id}`
    ),
    sets: mergeById(remote.sets, remappedLocalSets, (s) => s.set_id).sort(
      (a, b) => a.set_id - b.set_id
    ),
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSetsToCsv(
  sets: SetLog[],
  exercises: Exercise[],
  routines: Routine[]
): string {
  const exMap = new Map(exercises.map((e) => [e.exercise_id, e]));
  const rtMap = new Map(routines.map((r) => [r.routine_id, r]));

  const headers = [
    'set_id',
    'session_id',
    'workout_date',
    'routine_id',
    'routine_name',
    'exercise_id',
    'exercise_name',
    'weight_mode',
    'set_number',
    'weight_entered',
    'weight_total',
    'unit',
    'reps',
    'to_failure',
    'could_do_more',
    'injury',
    'started_at',
    'ended_at',
    'set_duration_sec',
    'rest_duration_sec',
    'logged_at',
  ];

  const rows = [...sets]
    .sort((a, b) => a.set_id - b.set_id)
    .map((s) => {
      const ex = exMap.get(s.exercise_id);
      const rt = rtMap.get(s.routine_id);
      return [
        s.set_id,
        s.session_id,
        s.workout_date,
        s.routine_id,
        rt?.name ?? '',
        s.exercise_id,
        ex?.name ?? '',
        ex?.weight_mode ?? 'total',
        s.set_number,
        s.weight_entered,
        s.weight_total,
        ex?.unit ?? 'lbs',
        s.reps,
        s.to_failure,
        s.could_do_more,
        Boolean(s.injury),
        s.started_at,
        s.ended_at,
        s.set_duration_sec,
        s.rest_duration_sec,
        s.logged_at,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  return [headers.join(','), ...rows].join('\n');
}

export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  return trimmed;
}
