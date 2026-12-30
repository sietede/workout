import { describe, expect, it } from 'vitest';
import {
  computeTotalWeight,
  exportSetsToCsv,
  getExerciseConfiguredSettings,
  getLastRoutineExerciseSkip,
  getLastRoutineExerciseSummary,
  getNextSetPrefill,
  getUpNextExerciseId,
  mergeAndRebaseSnapshots,
  parseSpreadsheetId,
  type SessionExerciseItem,
} from './workoutLogic';
import {
  createEmptyDatabase,
  type Exercise,
  type SessionExercise,
  type SetLog,
  type WorkoutSession,
} from '../types/models';

const makeExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  exercise_id: 1,
  name: 'Deadlift',
  machine_id: '',
  weight_mode: 'half_bar',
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
  ...overrides,
});

describe('workoutLogic', () => {
  it('computes total weight for all weight modes', () => {
    expect(computeTotalWeight(115, 'half_bar')).toBe(230);
    expect(computeTotalWeight(67.5, 'half_bar')).toBe(135);
    expect(computeTotalWeight(30, 'per_hand')).toBe(60);
    expect(computeTotalWeight(143, 'total')).toBe(143);
    expect(computeTotalWeight(80, 'bodyweight')).toBeNull();
  });

  it('returns only configured non-empty settings (sparse display)', () => {
    const fly = makeExercise({
      exercise_id: 2,
      name: 'Pectoral Fly',
      machine_id: '110',
      seat_height: '4',
      angle: '5',
      cue: 'elbows',
    });
    const settings = getExerciseConfiguredSettings(fly);
    expect(settings).toEqual([
      { key: 'seat_height', label: 'Seat', value: '4' },
      { key: 'angle', label: 'Angle', value: '5' },
    ]);

    const legExt = makeExercise({
      exercise_id: 3,
      name: 'Leg Extension',
      seat_height: '3',
      foot_pad: 'XL',
      s1: '5',
    });
    expect(getExerciseConfiguredSettings(legExt).map((s) => s.value)).toEqual(['3', 'XL', '5']);
  });

  it('pre-fills Set 1 with MAX weight from the last session of the SAME routine, and Set 2+ from today previous set', () => {
    const squat = makeExercise({ exercise_id: 10, name: 'Squat', weight_mode: 'half_bar' });
    const sessions: WorkoutSession[] = [
      {
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1, // Push 1
        started_at: '2026-12-20T10:00:00Z',
        completed_at: null,
        notes: '',
      },
      {
        session_id: 2,
        workout_date: '2026-12-24',
        routine_id: 2, // Push 2 (different routine, higher weight — must be ignored for Push 1!)
        started_at: '2026-12-24T10:00:00Z',
        completed_at: null,
        notes: '',
      },
      {
        session_id: 3,
        workout_date: '2026-12-27',
        routine_id: 1, // Current Push 1 session
        started_at: '2026-12-27T10:00:00Z',
        completed_at: null,
        notes: '',
      },
    ];

    const allSets: SetLog[] = [
      {
        set_id: 1,
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        exercise_id: 10,
        set_number: 1,
        weight_entered: 67.5,
        weight_total: 135,
        reps: 10,
        to_failure: false,
        could_do_more: false,
        injury: true,
        started_at: null,
        ended_at: null,
        set_duration_sec: null,
        rest_duration_sec: null,
        logged_at: '2026-12-20T10:05:00Z',
      },
      {
        set_id: 2,
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        exercise_id: 10,
        set_number: 2,
        weight_entered: 62.5,
        weight_total: 125,
        reps: 8,
        to_failure: true,
        could_do_more: false,
        injury: false,
        started_at: null,
        ended_at: null,
        set_duration_sec: null,
        rest_duration_sec: null,
        logged_at: '2026-12-20T10:08:00Z',
      },
      {
        set_id: 3,
        session_id: 2,
        workout_date: '2026-12-24',
        routine_id: 2,
        exercise_id: 10,
        set_number: 1,
        weight_entered: 80,
        weight_total: 160,
        reps: 6,
        to_failure: false,
        could_do_more: true,
        injury: false,
        started_at: null,
        ended_at: null,
        set_duration_sec: null,
        rest_duration_sec: null,
        logged_at: '2026-12-24T10:05:00Z',
      },
    ];

    const summary = getLastRoutineExerciseSummary(10, 1, 3, sessions, allSets);
    expect(summary?.maxWeight).toBe(67.5);
    expect(summary?.repsAtMaxWeight).toBe(10);
    expect(summary?.effortHint).toBe('failure');
    expect(summary?.hadInjury).toBe(true);
    expect(summary?.injuryCount).toBe(1);

    // Set 1 today -> max from last Push 1 session (67.5 x 10), NOT Push 2's 80
    const set1Prefill = getNextSetPrefill(squat, 1, 3, [], sessions, allSets);
    expect(set1Prefill).toEqual({
      weight: 67.5,
      reps: 10,
      source: 'last_session_max',
    });

    // Set 2 today -> previous set today (e.g. dropped to 65 x 9)
    const todaySet1: SetLog = {
      ...allSets[0],
      set_id: 4,
      session_id: 3,
      workout_date: '2026-12-27',
      weight_entered: 65,
      weight_total: 130,
      reps: 9,
    };
    const set2Prefill = getNextSetPrefill(squat, 1, 3, [todaySet1], sessions, [...allSets, todaySet1]);
    expect(set2Prefill).toEqual({
      weight: 65,
      reps: 9,
      source: 'today_previous_set',
    });
  });

  it('pre-fills bodyweight exercises (Abs Roller) with max reps and null weight', () => {
    const absRoller = makeExercise({ exercise_id: 20, name: 'Abs Roller', weight_mode: 'bodyweight' });
    const sessions: WorkoutSession[] = [
      {
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        started_at: '2026-12-20T10:00:00Z',
        completed_at: null,
        notes: '',
      },
    ];
    const sets: SetLog[] = [
      {
        set_id: 1,
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        exercise_id: 20,
        set_number: 1,
        weight_entered: null,
        weight_total: null,
        reps: 20,
        to_failure: false,
        could_do_more: true,
        injury: false,
        started_at: null,
        ended_at: null,
        set_duration_sec: 42,
        rest_duration_sec: null,
        logged_at: '2026-12-20T10:15:00Z',
      },
    ];
    expect(getNextSetPrefill(absRoller, 1, 2, [], sessions, sets)).toEqual({
      weight: null,
      reps: 20,
      source: 'last_session_max',
    });
  });

  it('highlights the Up Next incomplete, non-skipped exercise in preferred order', () => {
    const items: SessionExerciseItem[] = [
      {
        exercise: makeExercise({ exercise_id: 1, name: 'Deadlift' }),
        source: 'routine',
        sortOrder: 1,
        targetSets: 4,
        completedSets: 4,
        status: 'completed',
        note: '',
        lastSummary: null,
        lastSkip: null,
      },
      {
        exercise: makeExercise({ exercise_id: 2, name: 'Low Row' }),
        source: 'routine',
        sortOrder: 2,
        targetSets: 4,
        completedSets: 0,
        status: 'skipped',
        note: 'Machine occupied',
        lastSummary: null,
        lastSkip: null,
      },
      {
        exercise: makeExercise({ exercise_id: 3, name: 'Lat Pulldown' }),
        source: 'routine',
        sortOrder: 3,
        targetSets: 4,
        completedSets: 2,
        status: 'active',
        note: '',
        lastSummary: null,
        lastSkip: null,
      },
      {
        exercise: makeExercise({ exercise_id: 4, name: 'Bicep Curl' }),
        source: 'routine',
        sortOrder: 4,
        targetSets: 4,
        completedSets: 4,
        status: 'completed',
        note: '',
        lastSummary: null,
        lastSkip: null,
      },
    ];
    expect(getUpNextExerciseId(items)).toBe(3);
  });

  it('surfaces skip info from the most recent same-routine session while pre-filling from last completed session', () => {
    const bench = makeExercise({ exercise_id: 5, name: 'Bench Press', weight_mode: 'half_bar' });
    const sessions: WorkoutSession[] = [
      {
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        started_at: '2026-12-20T10:00:00Z',
        completed_at: null,
        notes: '',
      },
      {
        session_id: 2,
        workout_date: '2026-12-27',
        routine_id: 1,
        started_at: '2026-12-27T10:00:00Z',
        completed_at: null,
        notes: '',
      },
      {
        session_id: 3,
        workout_date: '2026-12-30',
        routine_id: 1,
        started_at: '2026-12-30T10:00:00Z',
        completed_at: null,
        notes: '',
      },
    ];
    const sessionExercises: SessionExercise[] = [
      {
        session_id: 2,
        exercise_id: 5,
        source: 'routine',
        status: 'skipped',
        note: 'Injury',
      },
    ];
    const sets: SetLog[] = [
      {
        set_id: 1,
        session_id: 1,
        workout_date: '2026-12-20',
        routine_id: 1,
        exercise_id: 5,
        set_number: 1,
        weight_entered: 75,
        weight_total: 150,
        reps: 10,
        to_failure: false,
        could_do_more: false,
        injury: false,
        started_at: null,
        ended_at: '2026-12-20T10:05:00Z',
        set_duration_sec: null,
        rest_duration_sec: null,
        logged_at: '2026-12-20T10:05:00Z',
      },
    ];

    const lastSkip = getLastRoutineExerciseSkip(5, 1, 3, sessions, sessionExercises);
    expect(lastSkip).toEqual({
      sessionId: 2,
      workoutDate: '2026-12-27',
      note: 'Injury',
    });

    // Weight pre-fill still pulls from the last completed session (Dec 20)
    expect(getNextSetPrefill(bench, 1, 3, [], sessions, sets)).toEqual({
      weight: 75,
      reps: 10,
      source: 'last_session_max',
    });
  });

  it('rebases colliding unsynced local integer IDs across all foreign keys', () => {
    const remote = createEmptyDatabase();
    remote.exercises.push(makeExercise({ exercise_id: 1, name: 'Remote Bench' }));
    remote.routines.push({ routine_id: 1, name: 'Remote Push', archived: false });

    const local = createEmptyDatabase();
    local.exercises.push(makeExercise({ exercise_id: 1, name: 'Local Offline Curl' }));
    local.routines.push({ routine_id: 1, name: 'Local Offline Pull', archived: false });
    local.routineExercises.push({ routine_id: 1, exercise_id: 1, sort_order: 1, target_sets: 4 });
    local.sessions.push({
      session_id: 1,
      workout_date: '2026-12-30',
      routine_id: 1,
      started_at: '2026-12-30T10:00:00Z',
      completed_at: null,
      notes: '',
    });
    local.sets.push({
      set_id: 1,
      session_id: 1,
      workout_date: '2026-12-30',
      routine_id: 1,
      exercise_id: 1,
      set_number: 1,
      weight_entered: 30,
      weight_total: 30,
      reps: 12,
      to_failure: false,
      could_do_more: false,
      injury: false,
      started_at: null,
      ended_at: null,
      set_duration_sec: null,
      rest_duration_sec: null,
      logged_at: '2026-12-30T10:05:00Z',
    });

    const merged = mergeAndRebaseSnapshots(local, remote, {
      exerciseIds: [1],
      routineIds: [1],
      sessionIds: [1],
      setIds: [1],
      dirty: true,
      lastSyncedAt: null,
    });

    expect(merged.exercises.map((e) => [e.exercise_id, e.name])).toEqual([
      [1, 'Remote Bench'],
      [2, 'Local Offline Curl'],
    ]);
    expect(merged.routines.map((r) => [r.routine_id, r.name])).toEqual([
      [1, 'Remote Push'],
      [2, 'Local Offline Pull'],
    ]);
    expect(merged.routineExercises[0]).toEqual({
      routine_id: 2,
      exercise_id: 2,
      sort_order: 1,
      target_sets: 4,
    });
    expect(merged.sets[0].routine_id).toBe(2);
    expect(merged.sets[0].exercise_id).toBe(2);
  });

  it('parses Google Spreadsheet IDs from URLs and exports valid CSV', () => {
    expect(
      parseSpreadsheetId(
        'https://docs.google.com/spreadsheets/d/1_dOj0XAkEJFU_LWvj_H-oUUsxl2OkaiBpwSFAmXvl30/edit#gid=0'
      )
    ).toBe('1_dOj0XAkEJFU_LWvj_H-oUUsxl2OkaiBpwSFAmXvl30');

    const csv = exportSetsToCsv(
      [
        {
          set_id: 1,
          session_id: 1,
          workout_date: '2026-12-30',
          routine_id: 1,
          exercise_id: 1,
          set_number: 1,
          weight_entered: 115,
          weight_total: 230,
          reps: 8,
          to_failure: false,
          could_do_more: false,
          injury: true,
          started_at: '2026-12-30T10:00:00Z',
          ended_at: '2026-12-30T10:00:35Z',
          set_duration_sec: 35,
          rest_duration_sec: 90,
          logged_at: '2026-12-30T10:00:40Z',
        },
      ],
      [makeExercise({ exercise_id: 1, name: 'Deadlift' })],
      [{ routine_id: 1, name: 'Pull', archived: false }]
    );

    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('Pull,1,Deadlift,half_bar,1,115,230,lbs,8,false,false,true');
  });
});
