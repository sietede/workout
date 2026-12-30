export type WeightMode = 'total' | 'half_bar' | 'per_hand' | 'bodyweight';
export type WeightUnit = 'lbs' | 'kg';
export type SessionExerciseSource = 'routine' | 'adhoc';
export type SessionExerciseStatus = 'active' | 'completed' | 'skipped';
export type EffortFlag = 'more' | 'failure' | null;

export interface Exercise {
  exercise_id: number;
  name: string;
  machine_id: string;
  weight_mode: WeightMode;
  unit: WeightUnit;
  seat_height: string;
  back_pad: string;
  angle: string;
  cable_height: string;
  rack_height: string;
  safety_height: string;
  foot_pad: string;
  s1: string;
  s2: string;
  s3: string;
  cue: string;
  archived: boolean;
}

export interface Routine {
  routine_id: number;
  name: string;
  archived: boolean;
}

export interface RoutineExercise {
  routine_id: number;
  exercise_id: number;
  sort_order: number;
  target_sets: number;
}

export interface WorkoutSession {
  session_id: number;
  workout_date: string; // YYYY-MM-DD
  routine_id: number;
  started_at: string; // ISO-8601
  completed_at: string | null;
  notes: string;
}

export interface SessionExercise {
  session_id: number;
  exercise_id: number;
  source: SessionExerciseSource;
  status: SessionExerciseStatus;
  note: string;
}

export interface SetLog {
  set_id: number;
  session_id: number;
  workout_date: string; // YYYY-MM-DD
  routine_id: number;
  exercise_id: number;
  set_number: number;
  weight_entered: number | null;
  weight_total: number | null;
  reps: number;
  to_failure: boolean;
  could_do_more: boolean;
  injury: boolean;
  started_at: string | null;
  ended_at: string | null;
  set_duration_sec: number | null;
  rest_duration_sec: number | null;
  logged_at: string; // ISO-8601
}

export interface WorkoutDatabase {
  exercises: Exercise[];
  routines: Routine[];
  routineExercises: RoutineExercise[];
  sessions: WorkoutSession[];
  sessionExercises: SessionExercise[];
  sets: SetLog[];
}

export interface UnsyncedTracker {
  exerciseIds: number[];
  routineIds: number[];
  sessionIds: number[];
  setIds: number[];
  dirty: boolean;
  lastSyncedAt: string | null;
}

export interface SyncConfig {
  googleClientId: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  userEmail: string;
  autoSync: boolean;
}

export interface ConfiguredSetting {
  key: string;
  label: string;
  value: string;
}

export const KNOWN_SETTING_FIELDS: ReadonlyArray<{
  key: keyof Pick<
    Exercise,
    | 'seat_height'
    | 'back_pad'
    | 'angle'
    | 'cable_height'
    | 'rack_height'
    | 'safety_height'
    | 'foot_pad'
    | 's1'
    | 's2'
    | 's3'
  >;
  label: string;
  shortLabel: string;
  placeholder: string;
  isGeneric?: boolean;
}> = [
  { key: 'seat_height', label: 'Seat Height', shortLabel: 'Seat', placeholder: 'e.g. 4' },
  { key: 'back_pad', label: 'Back / Chest Pad', shortLabel: 'Pad', placeholder: 'e.g. 3' },
  { key: 'angle', label: 'Arm / Lever Angle', shortLabel: 'Angle', placeholder: 'e.g. 5' },
  { key: 'cable_height', label: 'Cable / Pulley Height', shortLabel: 'Cable', placeholder: 'e.g. 4' },
  { key: 'rack_height', label: 'Rack / J-Cup Height', shortLabel: 'Rack', placeholder: 'e.g. 15-' },
  { key: 'safety_height', label: 'Safety Pin Height', shortLabel: 'Safety', placeholder: 'e.g. 6+' },
  { key: 'foot_pad', label: 'Foot / Leg Pad', shortLabel: 'Foot', placeholder: 'e.g. XL or D' },
  { key: 's1', label: 'Generic Setting S1', shortLabel: 'S1', placeholder: 'Custom value', isGeneric: true },
  { key: 's2', label: 'Generic Setting S2', shortLabel: 'S2', placeholder: 'Custom value', isGeneric: true },
  { key: 's3', label: 'Generic Setting S3', shortLabel: 'S3', placeholder: 'Custom value', isGeneric: true },
];

export const WEIGHT_MODE_LABELS: Record<
  WeightMode,
  { label: string; badge: string; helper: string }
> = {
  total: {
    label: 'Total Weight',
    badge: 'Total',
    helper: 'Machine stack, cable, or total load.',
  },
  half_bar: {
    label: 'Half Bar (½ bar + 1 side)',
    badge: '½ bar + 1 side',
    helper: 'Enter half the bar plus one side of plates; total load is stored as 2×.',
  },
  per_hand: {
    label: 'Per Hand (Dumbbells)',
    badge: 'Per hand',
    helper: 'Enter one dumbbell weight; total load is stored as 2×.',
  },
  bodyweight: {
    label: 'Bodyweight / Reps Only',
    badge: 'Reps only',
    helper: 'Weight is hidden during logging; tracks repetitions only (e.g., Abs Roller).',
  },
};

export function createEmptyDatabase(): WorkoutDatabase {
  return {
    exercises: [],
    routines: [],
    routineExercises: [],
    sessions: [],
    sessionExercises: [],
    sets: [],
  };
}
