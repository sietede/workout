import {
  type EffortFlag,
  type Exercise,
  type Routine,
  type SetLog,
  type WorkoutDatabase,
} from '../types/models';
import { computeTotalWeight, getLocalDateIso, summarizeExerciseSets } from './workoutLogic';

const ROUTINE_SERIES_COLORS = [
  'var(--accent-amber)',
  'var(--accent-rest)',
  'var(--accent-green)',
  '#a78bfa',
  '#f472b6',
];

export function buildRoutineColorMap(routineIds: number[]): Map<number, string> {
  const unique = Array.from(new Set(routineIds));
  const map = new Map<number, string>();
  unique.forEach((id, idx) => {
    map.set(id, ROUTINE_SERIES_COLORS[idx % ROUTINE_SERIES_COLORS.length]);
  });
  return map;
}

export type AnalyticsRange = '1M' | '3M' | '6M' | '1Y' | 'ALL';

export type ExerciseAnalyticsMetric =
  | 'weight'
  | 'e1rm'
  | 'volume'
  | 'totalReps'
  | 'maxReps';

export type WeightDisplayMode = 'entered' | 'total';

export interface ExerciseSessionPoint {
  sessionId: number;
  workoutDate: string;
  sortKey: string;
  routineId: number;
  routineName: string;
  skipped: boolean;
  skipNote: string;
  sets: SetLog[];
  maxWeightEntered: number | null;
  maxWeightTotal: number | null;
  repsAtMaxWeight: number;
  maxReps: number;
  totalReps: number;
  bestE1rmEntered: number | null;
  bestE1rmTotal: number | null;
  volumeEntered: number;
  volumeTotal: number;
  effortHint: EffortFlag;
  failureCount: number;
  moreCount: number;
  injuryCount: number;
  hadInjury: boolean;
  avgRestSec: number | null;
}

export interface ExerciseAnalyticsSummary {
  performedCount: number;
  skippedCount: number;
  bestWeightPoint: ExerciseSessionPoint | null;
  bestE1rmPoint: ExerciseSessionPoint | null;
  bestVolumePoint: ExerciseSessionPoint | null;
  bestMaxRepsPoint: ExerciseSessionPoint | null;
  bestTotalRepsPoint: ExerciseSessionPoint | null;
  firstComparedPoint: ExerciseSessionPoint | null;
  latestComparedPoint: ExerciseSessionPoint | null;
  weightDeltaEntered: number | null;
  weightDeltaTotal: number | null;
  weightDeltaPct: number | null;
  repsDelta: number | null;
  e1rmDeltaPct: number | null;
  lastPerformedDate: string | null;
  latestPerformedPoint: ExerciseSessionPoint | null;
  latestEffortHint: EffortFlag;
  hasInjurySessions: boolean;
}

export interface RoutineScopeOption {
  routineId: number;
  name: string;
  archived: boolean;
  sessionCount: number;
}

export interface RoutineExerciseOverviewRow {
  exercise: Exercise;
  sortOrder: number;
  targetSets: number;
  performedCount: number;
  latestPoint: ExerciseSessionPoint | null;
  latestNonInjuryPoint: ExerciseSessionPoint | null;
  latestSkip: { workoutDate: string; note: string } | null;
  deltaLabel: string | null;
  deltaDirection: 'up' | 'down' | 'flat' | null;
  sparklineValues: number[];
}

export interface RoutineAnalyticsOverview {
  routine: Routine;
  sessionCount: number;
  lastSessionDate: string | null;
  sessionsPerWeek: number | null;
  avgDaysBetweenSessions: number | null;
  trendingUpCount: number;
  comparedExerciseCount: number;
  rows: RoutineExerciseOverviewRow[];
}

function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeEpley1RM(weight: number | null, reps: number): number | null {
  if (weight === null || Number.isNaN(weight) || weight <= 0 || reps <= 0) return null;
  if (reps === 1) return roundTo(weight, 1);
  return roundTo(weight * (1 + reps / 30), 1);
}

export function getRangeCutoffIso(
  range: AnalyticsRange,
  referenceDate: Date = new Date()
): string | null {
  if (range === 'ALL') return null;
  const d = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  if (range === '1M') d.setMonth(d.getMonth() - 1);
  else if (range === '3M') d.setMonth(d.getMonth() - 3);
  else if (range === '6M') d.setMonth(d.getMonth() - 6);
  else if (range === '1Y') d.setFullYear(d.getFullYear() - 1);
  return getLocalDateIso(d);
}

function makeSessionSortKey(workoutDate: string, timestamp: string, sessionId: number): string {
  return `${workoutDate}|${timestamp}|${String(sessionId).padStart(10, '0')}`;
}

function resolveSetTotalWeight(set: SetLog, exercise: Exercise): number | null {
  if (exercise.weight_mode === 'bodyweight') return null;
  if (set.weight_total !== null && !Number.isNaN(set.weight_total)) {
    return set.weight_total;
  }
  return computeTotalWeight(set.weight_entered, exercise.weight_mode);
}

/**
 * Returns the routines relevant to an exercise (either linked in routineExercises
 * or referenced in logged sets / skipped session entries), along with session counts.
 */
export function getExerciseRoutineScopes(
  db: WorkoutDatabase,
  exerciseId: number
): RoutineScopeOption[] {
  const sessionMap = new Map(db.sessions.map((s) => [s.session_id, s]));
  const sessionsByRoutine = new Map<number, Set<number>>();
  const linkedRoutineIds = new Set<number>();

  for (const re of db.routineExercises) {
    if (re.exercise_id === exerciseId) {
      linkedRoutineIds.add(re.routine_id);
    }
  }

  for (const set of db.sets) {
    if (set.exercise_id !== exerciseId) continue;
    const routineId = sessionMap.get(set.session_id)?.routine_id ?? set.routine_id;
    const bucket = sessionsByRoutine.get(routineId) ?? new Set<number>();
    bucket.add(set.session_id);
    sessionsByRoutine.set(routineId, bucket);
  }

  for (const se of db.sessionExercises) {
    if (se.exercise_id !== exerciseId || se.status !== 'skipped') continue;
    const session = sessionMap.get(se.session_id);
    if (!session) continue;
    const bucket = sessionsByRoutine.get(session.routine_id) ?? new Set<number>();
    bucket.add(se.session_id);
    sessionsByRoutine.set(session.routine_id, bucket);
  }

  const relevantIds = new Set<number>([
    ...linkedRoutineIds,
    ...sessionsByRoutine.keys(),
  ]);

  const routineMap = new Map(db.routines.map((r) => [r.routine_id, r]));

  return Array.from(relevantIds)
    .map((routineId) => {
      const rt = routineMap.get(routineId);
      return {
        routineId,
        name: rt?.name ?? `Routine #${routineId}`,
        archived: rt?.archived ?? false,
        sessionCount: sessionsByRoutine.get(routineId)?.size ?? 0,
      };
    })
    .sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        b.sessionCount - a.sessionCount ||
        a.routineId - b.routineId
    );
}

export interface ExerciseHistoryOptions {
  routineId?: number | null;
  range?: AnalyticsRange;
  includeSkipped?: boolean;
  referenceDate?: Date;
}

/**
 * Builds chronological per-session analytics points for an exercise,
 * optionally scoped to a single routine and/or time window.
 */
export function getExerciseHistory(
  db: WorkoutDatabase,
  exerciseId: number,
  options: ExerciseHistoryOptions = {}
): ExerciseSessionPoint[] {
  const {
    routineId = null,
    range = 'ALL',
    includeSkipped = true,
    referenceDate,
  } = options;

  const exercise = db.exercises.find((e) => e.exercise_id === exerciseId);
  if (!exercise) return [];

  const sessionMap = new Map(db.sessions.map((s) => [s.session_id, s]));
  const routineMap = new Map(db.routines.map((r) => [r.routine_id, r]));
  const cutoffIso = getRangeCutoffIso(range, referenceDate);

  const setsBySession = new Map<number, SetLog[]>();
  for (const set of db.sets) {
    if (set.exercise_id !== exerciseId) continue;
    const session = sessionMap.get(set.session_id);
    const effectiveRoutineId = session?.routine_id ?? set.routine_id;
    if (routineId !== null && effectiveRoutineId !== routineId && set.routine_id !== routineId) {
      continue;
    }
    const list = setsBySession.get(set.session_id) ?? [];
    list.push(set);
    setsBySession.set(set.session_id, list);
  }

  const points: ExerciseSessionPoint[] = [];

  for (const [sessionId, sessionSets] of setsBySession.entries()) {
    const summary = summarizeExerciseSets(sessionSets);
    if (!summary) continue;

    const session = sessionMap.get(sessionId);
    const workoutDate = session?.workout_date ?? summary.sets[0]?.workout_date ?? '';
    if (cutoffIso && workoutDate && workoutDate < cutoffIso) continue;

    const effectiveRoutineId = session?.routine_id ?? summary.sets[0]?.routine_id ?? 0;
    const routineName = routineMap.get(effectiveRoutineId)?.name ?? `Routine #${effectiveRoutineId}`;
    const timestamp = session?.started_at ?? summary.sets[0]?.logged_at ?? '';

    let maxWeightTotal: number | null = null;
    let totalReps = 0;
    let bestE1rmEntered: number | null = null;
    let bestE1rmTotal: number | null = null;
    let volumeEntered = 0;
    let volumeTotal = 0;
    const validRests: number[] = [];

    for (const s of summary.sets) {
      totalReps += s.reps;
      const wTotal = resolveSetTotalWeight(s, exercise);
      if (wTotal !== null) {
        if (maxWeightTotal === null || wTotal > maxWeightTotal) {
          maxWeightTotal = wTotal;
        }
        volumeTotal += wTotal * s.reps;
        const e1rmT = computeEpley1RM(wTotal, s.reps);
        if (e1rmT !== null && (bestE1rmTotal === null || e1rmT > bestE1rmTotal)) {
          bestE1rmTotal = e1rmT;
        }
      }

      if (exercise.weight_mode !== 'bodyweight' && s.weight_entered !== null) {
        volumeEntered += s.weight_entered * s.reps;
        const e1rmE = computeEpley1RM(s.weight_entered, s.reps);
        if (e1rmE !== null && (bestE1rmEntered === null || e1rmE > bestE1rmEntered)) {
          bestE1rmEntered = e1rmE;
        }
      }

      if (
        s.rest_duration_sec !== null &&
        !Number.isNaN(s.rest_duration_sec) &&
        s.rest_duration_sec > 0 &&
        s.rest_duration_sec <= 900
      ) {
        validRests.push(s.rest_duration_sec);
      }
    }

    const avgRestSec =
      validRests.length > 0
        ? Math.round(validRests.reduce((acc, v) => acc + v, 0) / validRests.length)
        : null;

    points.push({
      sessionId,
      workoutDate,
      sortKey: makeSessionSortKey(workoutDate, timestamp, sessionId),
      routineId: effectiveRoutineId,
      routineName,
      skipped: false,
      skipNote: '',
      sets: summary.sets,
      maxWeightEntered: exercise.weight_mode === 'bodyweight' ? null : summary.maxWeight,
      maxWeightTotal,
      repsAtMaxWeight: summary.repsAtMaxWeight,
      maxReps: summary.maxReps,
      totalReps,
      bestE1rmEntered,
      bestE1rmTotal,
      volumeEntered: Math.round(volumeEntered),
      volumeTotal: Math.round(volumeTotal),
      effortHint: summary.effortHint,
      failureCount: summary.failureCount,
      moreCount: summary.moreCount,
      injuryCount: summary.injuryCount,
      hadInjury: summary.hadInjury,
      avgRestSec,
    });
  }

  if (includeSkipped) {
    for (const se of db.sessionExercises) {
      if (se.exercise_id !== exerciseId || se.status !== 'skipped') continue;
      if (setsBySession.has(se.session_id)) continue;

      const session = sessionMap.get(se.session_id);
      if (!session) continue;
      if (routineId !== null && session.routine_id !== routineId) continue;
      if (cutoffIso && session.workout_date && session.workout_date < cutoffIso) continue;

      const routineName =
        routineMap.get(session.routine_id)?.name ?? `Routine #${session.routine_id}`;

      points.push({
        sessionId: se.session_id,
        workoutDate: session.workout_date,
        sortKey: makeSessionSortKey(session.workout_date, session.started_at, se.session_id),
        routineId: session.routine_id,
        routineName,
        skipped: true,
        skipNote: se.note.trim(),
        sets: [],
        maxWeightEntered: null,
        maxWeightTotal: null,
        repsAtMaxWeight: 0,
        maxReps: 0,
        totalReps: 0,
        bestE1rmEntered: null,
        bestE1rmTotal: null,
        volumeEntered: 0,
        volumeTotal: 0,
        effortHint: null,
        failureCount: 0,
        moreCount: 0,
        injuryCount: 0,
        hadInjury: false,
        avgRestSec: null,
      });
    }
  }

  return points.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}

export function getPointMetricValue(
  point: ExerciseSessionPoint,
  metric: ExerciseAnalyticsMetric,
  weightDisplay: WeightDisplayMode,
  isBodyweight: boolean
): number | null {
  if (point.skipped) return null;
  if (isBodyweight) {
    return metric === 'totalReps' ? point.totalReps : point.maxReps;
  }
  switch (metric) {
    case 'weight':
      return weightDisplay === 'total' ? point.maxWeightTotal : point.maxWeightEntered;
    case 'e1rm':
      return weightDisplay === 'total' ? point.bestE1rmTotal : point.bestE1rmEntered;
    case 'volume':
      return weightDisplay === 'total' ? point.volumeTotal : point.volumeEntered;
    case 'totalReps':
      return point.totalReps;
    case 'maxReps':
      return point.maxReps;
    default:
      return weightDisplay === 'total' ? point.maxWeightTotal : point.maxWeightEntered;
  }
}

export function getExerciseAnalyticsSummary(
  points: ExerciseSessionPoint[],
  exercise: Exercise,
  options: { excludeInjury?: boolean } = {}
): ExerciseAnalyticsSummary {
  const { excludeInjury = true } = options;
  const performed = points.filter((p) => !p.skipped);
  const skippedCount = points.filter((p) => p.skipped).length;
  const hasInjurySessions = performed.some((p) => p.hadInjury);

  const nonInjury = performed.filter((p) => !p.hadInjury);
  const pool = excludeInjury && nonInjury.length > 0 ? nonInjury : performed;

  const isBodyweight = exercise.weight_mode === 'bodyweight';

  let bestWeightPoint: ExerciseSessionPoint | null = null;
  let bestE1rmPoint: ExerciseSessionPoint | null = null;
  let bestVolumePoint: ExerciseSessionPoint | null = null;
  let bestMaxRepsPoint: ExerciseSessionPoint | null = null;
  let bestTotalRepsPoint: ExerciseSessionPoint | null = null;

  for (const p of pool) {
    if (!isBodyweight && p.maxWeightEntered !== null) {
      if (
        !bestWeightPoint ||
        p.maxWeightEntered > (bestWeightPoint.maxWeightEntered ?? -Infinity) ||
        (p.maxWeightEntered === bestWeightPoint.maxWeightEntered &&
          p.repsAtMaxWeight > bestWeightPoint.repsAtMaxWeight)
      ) {
        bestWeightPoint = p;
      }
    }
    if (!isBodyweight && p.bestE1rmEntered !== null) {
      if (
        !bestE1rmPoint ||
        p.bestE1rmEntered > (bestE1rmPoint.bestE1rmEntered ?? -Infinity)
      ) {
        bestE1rmPoint = p;
      }
    }
    if (!isBodyweight && p.volumeTotal > 0) {
      if (!bestVolumePoint || p.volumeTotal > bestVolumePoint.volumeTotal) {
        bestVolumePoint = p;
      }
    }
    if (!bestMaxRepsPoint || p.maxReps > bestMaxRepsPoint.maxReps) {
      bestMaxRepsPoint = p;
    }
    if (!bestTotalRepsPoint || p.totalReps > bestTotalRepsPoint.totalReps) {
      bestTotalRepsPoint = p;
    }
  }

  const firstComparedPoint = pool.length >= 2 ? pool[0] : null;
  const latestComparedPoint = pool.length >= 2 ? pool[pool.length - 1] : null;
  const latestPerformedPoint = performed.length > 0 ? performed[performed.length - 1] : null;

  let weightDeltaEntered: number | null = null;
  let weightDeltaTotal: number | null = null;
  let weightDeltaPct: number | null = null;
  let repsDelta: number | null = null;
  let e1rmDeltaPct: number | null = null;

  if (firstComparedPoint && latestComparedPoint) {
    if (isBodyweight) {
      repsDelta = latestComparedPoint.maxReps - firstComparedPoint.maxReps;
    } else if (
      firstComparedPoint.maxWeightEntered !== null &&
      latestComparedPoint.maxWeightEntered !== null
    ) {
      weightDeltaEntered = roundTo(
        latestComparedPoint.maxWeightEntered - firstComparedPoint.maxWeightEntered,
        2
      );
      if (
        firstComparedPoint.maxWeightTotal !== null &&
        latestComparedPoint.maxWeightTotal !== null
      ) {
        weightDeltaTotal = roundTo(
          latestComparedPoint.maxWeightTotal - firstComparedPoint.maxWeightTotal,
          2
        );
      }
      if (firstComparedPoint.maxWeightEntered > 0) {
        weightDeltaPct = Math.round(
          (weightDeltaEntered / firstComparedPoint.maxWeightEntered) * 100
        );
      }
    }

    if (
      !isBodyweight &&
      firstComparedPoint.bestE1rmEntered &&
      latestComparedPoint.bestE1rmEntered
    ) {
      e1rmDeltaPct = Math.round(
        ((latestComparedPoint.bestE1rmEntered - firstComparedPoint.bestE1rmEntered) /
          firstComparedPoint.bestE1rmEntered) *
          100
      );
    }
  }

  const effortSource =
    nonInjury.length > 0 ? nonInjury[nonInjury.length - 1] : latestPerformedPoint;

  return {
    performedCount: performed.length,
    skippedCount,
    bestWeightPoint,
    bestE1rmPoint,
    bestVolumePoint,
    bestMaxRepsPoint,
    bestTotalRepsPoint,
    firstComparedPoint,
    latestComparedPoint,
    weightDeltaEntered,
    weightDeltaTotal,
    weightDeltaPct,
    repsDelta,
    e1rmDeltaPct,
    lastPerformedDate: latestPerformedPoint?.workoutDate ?? null,
    latestPerformedPoint,
    latestEffortHint: effortSource?.effortHint ?? null,
    hasInjurySessions,
  };
}

function parseIsoDateDays(isoDate: string): number | null {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
}

/**
 * Builds a routine-scoped overview of all exercises in a routine, showing each
 * exercise's history strictly within this routine (never mixed with other routines).
 */
export function getRoutineAnalyticsOverview(
  db: WorkoutDatabase,
  routineId: number,
  options: { range?: AnalyticsRange; referenceDate?: Date } = {}
): RoutineAnalyticsOverview | null {
  const { range = 'ALL', referenceDate } = options;
  const routine = db.routines.find((r) => r.routine_id === routineId);
  if (!routine) return null;

  const cutoffIso = getRangeCutoffIso(range, referenceDate);

  const routineSessions = db.sessions
    .filter((s) => s.routine_id === routineId)
    .filter((s) => !cutoffIso || s.workout_date >= cutoffIso)
    .sort((a, b) =>
      makeSessionSortKey(a.workout_date, a.started_at, a.session_id).localeCompare(
        makeSessionSortKey(b.workout_date, b.started_at, b.session_id)
      )
    );

  const sessionCount = routineSessions.length;
  const lastSessionDate =
    sessionCount > 0 ? routineSessions[sessionCount - 1].workout_date : null;

  let avgDaysBetweenSessions: number | null = null;
  let sessionsPerWeek: number | null = null;
  if (sessionCount >= 2) {
    const firstDay = parseIsoDateDays(routineSessions[0].workout_date);
    const lastDay = parseIsoDateDays(routineSessions[sessionCount - 1].workout_date);
    if (firstDay !== null && lastDay !== null) {
      const spanDays = Math.max(1, lastDay - firstDay);
      avgDaysBetweenSessions = roundTo(spanDays / (sessionCount - 1), 1);
      const spanWeeks = Math.max(1, spanDays / 7);
      sessionsPerWeek = roundTo(sessionCount / spanWeeks, 1);
    }
  }

  const exMap = new Map(db.exercises.map((e) => [e.exercise_id, e]));
  const links = db.routineExercises
    .filter((re) => re.routine_id === routineId)
    .sort((a, b) => a.sort_order - b.sort_order);

  const latestRoutineSession =
    sessionCount > 0 ? routineSessions[sessionCount - 1] : null;

  let trendingUpCount = 0;
  let comparedExerciseCount = 0;
  const rows: RoutineExerciseOverviewRow[] = [];

  for (const link of links) {
    const exercise = exMap.get(link.exercise_id);
    if (!exercise) continue;

    const points = getExerciseHistory(db, exercise.exercise_id, {
      routineId,
      range,
      includeSkipped: true,
      referenceDate,
    });
    const performed = points.filter((p) => !p.skipped);
    const nonInjury = performed.filter((p) => !p.hadInjury);
    const pool = nonInjury.length > 0 ? nonInjury : performed;
    const isBodyweight = exercise.weight_mode === 'bodyweight';

    const latestPoint = performed.length > 0 ? performed[performed.length - 1] : null;
    const latestNonInjuryPoint =
      nonInjury.length > 0 ? nonInjury[nonInjury.length - 1] : null;

    let latestSkip: { workoutDate: string; note: string } | null = null;
    if (latestRoutineSession) {
      const skipEntry = db.sessionExercises.find(
        (se) =>
          se.session_id === latestRoutineSession.session_id &&
          se.exercise_id === exercise.exercise_id &&
          se.status === 'skipped'
      );
      if (skipEntry) {
        latestSkip = {
          workoutDate: latestRoutineSession.workout_date,
          note: skipEntry.note.trim(),
        };
      }
    }

    let deltaLabel: string | null = null;
    let deltaDirection: 'up' | 'down' | 'flat' | null = null;

    if (pool.length >= 2) {
      comparedExerciseCount += 1;
      const first = pool[0];
      const last = pool[pool.length - 1];
      if (isBodyweight) {
        const diff = last.maxReps - first.maxReps;
        deltaLabel = diff === 0 ? '0 reps' : `${diff > 0 ? '+' : ''}${diff} reps`;
        deltaDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      } else if (first.maxWeightEntered !== null && last.maxWeightEntered !== null) {
        const diff = roundTo(last.maxWeightEntered - first.maxWeightEntered, 2);
        deltaLabel =
          diff === 0 ? `0 ${exercise.unit}` : `${diff > 0 ? '+' : ''}${diff} ${exercise.unit}`;
        deltaDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
        if (diff === 0 && last.repsAtMaxWeight !== first.repsAtMaxWeight) {
          const repDiff = last.repsAtMaxWeight - first.repsAtMaxWeight;
          deltaLabel = `${repDiff > 0 ? '+' : ''}${repDiff} reps`;
          deltaDirection = repDiff > 0 ? 'up' : 'down';
        }
      }
      if (deltaDirection === 'up') trendingUpCount += 1;
    }

    const sparklineValues = pool
      .slice(-12)
      .map((p) => (isBodyweight ? p.maxReps : (p.maxWeightEntered ?? 0)));

    rows.push({
      exercise,
      sortOrder: link.sort_order,
      targetSets: link.target_sets,
      performedCount: performed.length,
      latestPoint,
      latestNonInjuryPoint,
      latestSkip,
      deltaLabel,
      deltaDirection,
      sparklineValues,
    });
  }

  return {
    routine,
    sessionCount,
    lastSessionDate,
    sessionsPerWeek,
    avgDaysBetweenSessions,
    trendingUpCount,
    comparedExerciseCount,
    rows,
  };
}
