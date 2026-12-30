import { describe, expect, it } from 'vitest';
import {
  parseSheetRowsToDatabase,
  serializeDatabaseToSheetRows,
} from './googleSheetsAdapter';
import type { WorkoutDatabase } from '../types/models';

describe('googleSheetsAdapter serialization', () => {
  it('round-trips all 6 tables cleanly through sheet rows', () => {
    const original: WorkoutDatabase = {
      exercises: [
        {
          exercise_id: 1,
          name: 'Pectoral Fly',
          machine_id: '110',
          weight_mode: 'total',
          unit: 'lbs',
          seat_height: '4',
          back_pad: '',
          angle: '5',
          cable_height: '',
          rack_height: '',
          safety_height: '',
          foot_pad: '',
          s1: '',
          s2: '',
          s3: '',
          cue: 'elbows',
          archived: false,
        },
        {
          exercise_id: 2,
          name: 'Abs Roller',
          machine_id: '',
          weight_mode: 'bodyweight',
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
        },
      ],
      routines: [{ routine_id: 1, name: 'Push 1', archived: false }],
      routineExercises: [
        { routine_id: 1, exercise_id: 1, sort_order: 1, target_sets: 3 },
        { routine_id: 1, exercise_id: 2, sort_order: 2, target_sets: 4 },
      ],
      sessions: [
        {
          session_id: 1,
          workout_date: '2026-12-30',
          routine_id: 1,
          started_at: '2026-12-30T17:00:00.000Z',
          completed_at: null,
          notes: '',
        },
      ],
      sessionExercises: [
        {
          session_id: 1,
          exercise_id: 2,
          source: 'routine',
          status: 'skipped',
          note: 'Injury',
        },
      ],
      sets: [
        {
          set_id: 1,
          session_id: 1,
          workout_date: '2026-12-30',
          routine_id: 1,
          exercise_id: 1,
          set_number: 1,
          weight_entered: 120,
          weight_total: 120,
          reps: 10,
          to_failure: false,
          could_do_more: false,
          injury: true,
          started_at: '2026-12-30T17:05:00.000Z',
          ended_at: '2026-12-30T17:05:38.000Z',
          set_duration_sec: 38,
          rest_duration_sec: 92,
          logged_at: '2026-12-30T17:05:44.000Z',
        },
      ],
    };

    const rows = serializeDatabaseToSheetRows(original);
    const parsed = parseSheetRowsToDatabase(rows);
    expect(parsed).toEqual(original);
  });
});
