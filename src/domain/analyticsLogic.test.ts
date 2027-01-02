import { describe, expect, it } from 'vitest';
import { createEmptyDatabase, type Exercise, type SetLog, type WorkoutDatabase } from '../types/models';
import {
  computeEpley1RM,
  getExerciseAnalyticsSummary,
  getExerciseHistory,
  getExerciseRoutineScopes,
  getPointMetricValue,
  getRoutineAnalyticsOverview,
} from './analyticsLogic';

function makeExercise(partial: Partial<Exercise> & { exercise_id: number; name: string }): Exercise {
  return {
    machine_id: '',
    weight_mode: 'total',
    unit: 'lbs',
    seat_height: '',
    back_pad: '',
    angle: '',
    cable_height: '',
    rack_height: '',
    safety_height: '',
    foot_pad: '',
    s1: '',
    s2: '',
    s3: '',
    cue: '',
    archived: false,
    ...partial,
  };
}

function makeSet(partial: Partial<SetLog> & { set_id: number; session_id: number; routine_id: number; exercise_id: number }): SetLog {
  return {
    workout_date: '2026-12-01',
    set_number: 1,
    weight_entered: 100,
    weight_total: 100,
    reps: 10,
    to_failure: false,
    could_do_more: false,
    injury: false,
    started_at: null,
    ended_at: null,
    set_duration_sec: null,
    rest_duration_sec: null,
    logged_at: '2026-12-01T10:00:00.000Z',
    ...partial,
  };
}

function buildSampleDb(): WorkoutDatabase {
  const db = createEmptyDatabase();
  db.exercises = [
    makeExercise({ exercise_id: 1, name: 'Overhead Press', weight_mode: 'half_bar', machine_id: '118' }),
    makeExercise({ exercise_id: 2, name: 'Abs Roller', weight_mode: 'bodyweight' }),
  ];
  db.routines = [
    { routine_id: 1, name: 'Push 1', archived: false },
    { routine_id: 2, name: 'Push 2', archived: false },
  ];
  db.routineExercises = [
    { routine_id: 1, exercise_id: 1, sort_order: 1, target_sets: 4 },
    { routine_id: 1, exercise_id: 2, sort_order: 2, target_sets: 4 },
    { routine_id: 2, exercise_id: 1, sort_order: 1, target_sets: 4 },
  ];
  db.sessions = [
    { session_id: 10, workout_date: '2026-10-01', routine_id: 1, started_at: '2026-10-01T08:00:00Z', completed_at: null, notes: '' },
    { session_id: 11, workout_date: '2026-10-15', routine_id: 2, started_at: '2026-10-15T08:00:00Z', completed_at: null, notes: '' },
    { session_id: 12, workout_date: '2026-11-01', routine_id: 1, started_at: '2026-11-01T08:00:00Z', completed_at: null, notes: '' },
    { session_id: 13, workout_date: '2026-11-15', routine_id: 1, started_at: '2026-11-15T08:00:00Z', completed_at: null, notes: '' },
    { session_id: 14, workout_date: '2026-12-10', routine_id: 1, started_at: '2026-12-10T08:00:00Z', completed_at: null, notes: '' },
  ];
  db.sessionExercises = [
    { session_id: 12, exercise_id: 1, source: 'routine', status: 'skipped', note: 'Injury' },
  ];
  db.sets = [
    // Push 1 (Oct 1): OHP 35 half_bar (= 70 total)
    makeSet({ set_id: 1, session_id: 10, routine_id: 1, exercise_id: 1, workout_date: '2026-10-01', set_number: 1, weight_entered: 35, weight_total: 70, reps: 10, rest_duration_sec: null }),
    makeSet({ set_id: 2, session_id: 10, routine_id: 1, exercise_id: 1, workout_date: '2026-10-01', set_number: 2, weight_entered: 35, weight_total: 70, reps: 9, to_failure: true, rest_duration_sec: 120 }),
    // Push 2 (Oct 15): OHP 30 half_bar (= 60 total) — MUST NOT leak into Push 1 history
    makeSet({ set_id: 3, session_id: 11, routine_id: 2, exercise_id: 1, workout_date: '2026-10-15', set_number: 1, weight_entered: 30, weight_total: 60, reps: 10, rest_duration_sec: 90 }),
    // Push 1 (Nov 15): OHP injury dip 25 half_bar (= 50 total)
    makeSet({ set_id: 4, session_id: 13, routine_id: 1, exercise_id: 1, workout_date: '2026-11-15', set_number: 1, weight_entered: 25, weight_total: 50, reps: 10, injury: true, rest_duration_sec: 100 }),
    // Push 1 (Dec 10): OHP 40 half_bar (= 80 total)
    makeSet({ set_id: 5, session_id: 14, routine_id: 1, exercise_id: 1, workout_date: '2026-12-10', set_number: 1, weight_entered: 40, weight_total: 80, reps: 10, could_do_more: true, rest_duration_sec: 110 }),
    makeSet({ set_id: 6, session_id: 14, routine_id: 1, exercise_id: 1, workout_date: '2026-12-10', set_number: 2, weight_entered: 40, weight_total: 80, reps: 10, could_do_more: true, rest_duration_sec: 130 }),
    // Bodyweight Abs Roller on Push 1
    makeSet({ set_id: 7, session_id: 10, routine_id: 1, exercise_id: 2, workout_date: '2026-10-01', set_number: 1, weight_entered: null, weight_total: null, reps: 12 }),
    makeSet({ set_id: 8, session_id: 14, routine_id: 1, exercise_id: 2, workout_date: '2026-12-10', set_number: 1, weight_entered: null, weight_total: null, reps: 16 }),
    makeSet({ set_id: 9, session_id: 14, routine_id: 1, exercise_id: 2, workout_date: '2026-12-10', set_number: 2, weight_entered: null, weight_total: null, reps: 14 }),
  ];
  return db;
}

describe('analyticsLogic', () => {
  it('computes Epley estimated 1RM accurately', () => {
    expect(computeEpley1RM(100, 1)).toBe(100);
    expect(computeEpley1RM(100, 10)).toBe(133.3);
    expect(computeEpley1RM(null, 10)).toBeNull();
    expect(computeEpley1RM(100, 0)).toBeNull();
  });

  it('strictly isolates routine-scoped exercise history from other routines', () => {
    const db = buildSampleDb();
    const allHistory = getExerciseHistory(db, 1, { routineId: null });
    const push1History = getExerciseHistory(db, 1, { routineId: 1 });
    const push2History = getExerciseHistory(db, 1, { routineId: 2 });

    expect(allHistory.map((p) => p.sessionId)).toEqual([10, 11, 12, 13, 14]);
    expect(push1History.map((p) => p.sessionId)).toEqual([10, 12, 13, 14]);
    expect(push1History.every((p) => p.routineId === 1)).toBe(true);
    expect(push1History[1].skipped).toBe(true);
    expect(push1History[1].skipNote).toBe('Injury');

    expect(push2History.map((p) => p.sessionId)).toEqual([11]);
    expect(push2History[0].maxWeightEntered).toBe(30);
    expect(push2History[0].maxWeightTotal).toBe(60);
  });

  it('filters history by time range relative to referenceDate', () => {
    const db = buildSampleDb();
    const ref = new Date(2026, 11, 15); // 2026-12-15
    const oneMonth = getExerciseHistory(db, 1, { routineId: 1, range: '1M', referenceDate: ref });
    expect(oneMonth.map((p) => p.sessionId)).toEqual([13, 14]);
  });

  it('computes summary PRs, progression deltas, volume, and avg rest while excluding injury dips', () => {
    const db = buildSampleDb();
    const ex = db.exercises[0];
    const push1 = getExerciseHistory(db, 1, { routineId: 1 });
    const summary = getExerciseAnalyticsSummary(push1, ex, { excludeInjury: true });

    expect(summary.performedCount).toBe(3);
    expect(summary.skippedCount).toBe(1);
    expect(summary.hasInjurySessions).toBe(true);
    expect(summary.bestWeightPoint?.sessionId).toBe(14);
    expect(summary.bestWeightPoint?.maxWeightEntered).toBe(40);
    expect(summary.bestWeightPoint?.maxWeightTotal).toBe(80);
    expect(summary.weightDeltaEntered).toBe(5); // 40 - 35 (skips injury dip at 25)
    expect(summary.weightDeltaTotal).toBe(10);
    expect(summary.latestEffortHint).toBe('more');

    const decPoint = push1.find((p) => p.sessionId === 14)!;
    expect(decPoint.volumeEntered).toBe(800);
    expect(decPoint.volumeTotal).toBe(1600);
    expect(decPoint.avgRestSec).toBe(120);
    expect(getPointMetricValue(decPoint, 'weight', 'entered', false)).toBe(40);
    expect(getPointMetricValue(decPoint, 'weight', 'total', false)).toBe(80);
  });

  it('handles bodyweight exercises with maxReps and totalReps', () => {
    const db = buildSampleDb();
    const bw = db.exercises[1];
    const history = getExerciseHistory(db, 2, { routineId: 1 });
    const summary = getExerciseAnalyticsSummary(history, bw);

    expect(summary.bestWeightPoint).toBeNull();
    expect(summary.bestMaxRepsPoint?.maxReps).toBe(16);
    expect(summary.bestTotalRepsPoint?.totalReps).toBe(30);
    expect(summary.repsDelta).toBe(4);
    expect(getPointMetricValue(history[1], 'maxReps', 'entered', true)).toBe(16);
    expect(getPointMetricValue(history[1], 'totalReps', 'entered', true)).toBe(30);
  });

  it('builds routine overview strictly from that routine and lists routine scopes', () => {
    const db = buildSampleDb();
    const scopes = getExerciseRoutineScopes(db, 1);
    expect(scopes.map((s) => s.routineId)).toEqual([1, 2]);
    expect(scopes[0].sessionCount).toBe(4); // 3 performed + 1 skipped
    expect(scopes[1].sessionCount).toBe(1);

    const overview = getRoutineAnalyticsOverview(db, 1);
    expect(overview).not.toBeNull();
    expect(overview!.sessionCount).toBe(4);
    expect(overview!.trendingUpCount).toBe(2);
    expect(overview!.rows).toHaveLength(2);
    expect(overview!.rows[0].deltaLabel).toBe('+5 lbs');
    expect(overview!.rows[0].sparklineValues).toEqual([35, 40]);
    expect(overview!.rows[1].deltaLabel).toBe('+4 reps');
    expect(overview!.rows[1].sparklineValues).toEqual([12, 16]);
  });
});
