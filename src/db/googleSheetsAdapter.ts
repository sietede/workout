import {
  type Exercise,
  type Routine,
  type RoutineExercise,
  type SessionExercise,
  type SessionExerciseSource,
  type SessionExerciseStatus,
  type SetLog,
  type WeightMode,
  type WeightUnit,
  type WorkoutDatabase,
  type WorkoutSession,
} from '../types/models';
import type { RemoteSpreadsheetMeta, StorageAdapter } from './storageAdapter';

export const SHEET_TABS = {
  exercises: 'Exercises',
  routines: 'Routines',
  routineExercises: 'RoutineExercises',
  sessions: 'Sessions',
  sessionExercises: 'SessionExercises',
  sets: 'Sets',
} as const;

export const SHEET_HEADERS: Record<keyof typeof SHEET_TABS, string[]> = {
  exercises: [
    'exercise_id',
    'name',
    'machine_id',
    'weight_mode',
    'unit',
    'seat_height',
    'back_pad',
    'angle',
    'cable_height',
    'rack_height',
    'safety_height',
    'foot_pad',
    's1',
    's2',
    's3',
    'cue',
    'archived',
  ],
  routines: ['routine_id', 'name', 'archived'],
  routineExercises: ['routine_id', 'exercise_id', 'sort_order', 'target_sets'],
  sessions: ['session_id', 'workout_date', 'routine_id', 'started_at', 'completed_at', 'notes'],
  sessionExercises: ['session_id', 'exercise_id', 'source', 'status', 'note'],
  sets: [
    'set_id',
    'session_id',
    'workout_date',
    'routine_id',
    'exercise_id',
    'set_number',
    'weight_entered',
    'weight_total',
    'reps',
    'to_failure',
    'could_do_more',
    'injury',
    'started_at',
    'ended_at',
    'set_duration_sec',
    'rest_duration_sec',
    'logged_at',
  ],
};

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
// Narrow, non-sensitive scope: accesses ONLY workout spreadsheets created/opened by this app
const SHEETS_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Google session expired. Tap Reconnect to continue syncing.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (response: {
              access_token?: string;
              expires_in?: number | string;
              error?: string;
              error_description?: string;
            }) => void;
          }) => { requestAccessToken: (override?: { prompt?: string; hint?: string }) => void };
        };
      };
    };
  }
}

export interface GoogleAccessTokenResult {
  accessToken: string;
  expiresAt: number;
  email: string;
}

export async function requestGoogleAccessToken(
  clientId: string,
  options: { hint?: string; selectAccount?: boolean } = {}
): Promise<GoogleAccessTokenResult> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('Please enter your Google OAuth Client ID first.');
  }
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error(
      'Google Identity Services script has not loaded yet. Check your internet connection and retry.'
    );
  }

  const hint = options.selectAccount ? undefined : options.hint?.trim() || undefined;
  const prompt = options.selectAccount || !hint ? 'select_account' : '';

  const { accessToken, expiresInSec } = await new Promise<{
    accessToken: string;
    expiresInSec: number;
  }>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: SHEETS_SCOPE,
      ...(hint ? { hint } : {}),
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        const rawExp = Number(resp.expires_in);
        const expiresInSec = Number.isFinite(rawExp) && rawExp > 0 ? rawExp : 3600;
        resolve({ accessToken: resp.access_token, expiresInSec });
      },
    });
    client.requestAccessToken({ prompt, ...(hint ? { hint } : {}) });
  });

  // Subtract a 60-second safety margin so we never attempt a sync right on the expiry boundary
  const expiresAt = Date.now() + Math.max(60, expiresInSec - 60) * 1000;

  let email = hint ?? '';
  try {
    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (userRes.ok) {
      const info = (await userRes.json()) as { email?: string };
      if (info.email) email = info.email;
    }
  } catch {
    // Email lookup is optional
  }

  return { accessToken, expiresAt, email };
}

function toCell(v: string | number | boolean | null | undefined): string | number | boolean {
  if (v === null || v === undefined) return '';
  return v;
}

function toInt(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  const parsed = Number.parseInt(String(val ?? '').trim(), 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toNullableFloat(val: unknown): number | null {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const parsed = Number.parseFloat(String(val));
  return Number.isNaN(parsed) ? null : parsed;
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const parsed = Number.parseInt(String(val), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function toBool(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  return String(val ?? '').trim().toLowerCase() === 'true';
}

function toStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val);
}

function toNullableStr(val: unknown): string | null {
  const s = toStr(val).trim();
  return s.length > 0 ? s : null;
}

export function serializeDatabaseToSheetRows(
  db: WorkoutDatabase
): Record<keyof typeof SHEET_TABS, (string | number | boolean)[][]> {
  return {
    exercises: [
      SHEET_HEADERS.exercises,
      ...[...db.exercises]
        .sort((a, b) => a.exercise_id - b.exercise_id)
        .map((e) => [
          e.exercise_id,
          e.name,
          e.machine_id,
          e.weight_mode,
          e.unit,
          e.seat_height,
          e.back_pad,
          e.angle,
          e.cable_height,
          e.rack_height,
          e.safety_height,
          e.foot_pad,
          e.s1,
          e.s2,
          e.s3,
          e.cue,
          e.archived,
        ]),
    ],
    routines: [
      SHEET_HEADERS.routines,
      ...[...db.routines]
        .sort((a, b) => a.routine_id - b.routine_id)
        .map((r) => [r.routine_id, r.name, r.archived]),
    ],
    routineExercises: [
      SHEET_HEADERS.routineExercises,
      ...[...db.routineExercises]
        .sort((a, b) => a.routine_id - b.routine_id || a.sort_order - b.sort_order)
        .map((re) => [re.routine_id, re.exercise_id, re.sort_order, re.target_sets]),
    ],
    sessions: [
      SHEET_HEADERS.sessions,
      ...[...db.sessions]
        .sort((a, b) => a.session_id - b.session_id)
        .map((s) => [
          s.session_id,
          s.workout_date,
          s.routine_id,
          s.started_at,
          toCell(s.completed_at),
          s.notes,
        ]),
    ],
    sessionExercises: [
      SHEET_HEADERS.sessionExercises,
      ...db.sessionExercises.map((se) => [
        se.session_id,
        se.exercise_id,
        se.source,
        se.status,
        se.note,
      ]),
    ],
    sets: [
      SHEET_HEADERS.sets,
      ...[...db.sets]
        .sort((a, b) => a.set_id - b.set_id)
        .map((s) => [
          s.set_id,
          s.session_id,
          s.workout_date,
          s.routine_id,
          s.exercise_id,
          s.set_number,
          toCell(s.weight_entered),
          toCell(s.weight_total),
          s.reps,
          s.to_failure,
          s.could_do_more,
          Boolean(s.injury),
          toCell(s.started_at),
          toCell(s.ended_at),
          toCell(s.set_duration_sec),
          toCell(s.rest_duration_sec),
          s.logged_at,
        ]),
    ],
  };
}

function rowsToObjects(rows: unknown[][] | undefined): Record<string, unknown>[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h ?? '').trim());
  const out: Record<string, unknown>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c] ?? '';
    }
    out.push(obj);
  }
  return out;
}

export function parseSheetRowsToDatabase(
  tabRows: Partial<Record<keyof typeof SHEET_TABS, unknown[][]>>
): WorkoutDatabase {
  const validWeightModes = new Set<WeightMode>(['total', 'half_bar', 'per_hand', 'bodyweight']);
  const validUnits = new Set<WeightUnit>(['lbs', 'kg']);
  const validSources = new Set<SessionExerciseSource>(['routine', 'adhoc']);
  const validStatuses = new Set<SessionExerciseStatus>(['active', 'completed', 'skipped']);

  const exercises: Exercise[] = rowsToObjects(tabRows.exercises)
    .map((o) => {
      const modeRaw = toStr(o.weight_mode) as WeightMode;
      const unitRaw = toStr(o.unit) as WeightUnit;
      return {
        exercise_id: toInt(o.exercise_id),
        name: toStr(o.name).trim(),
        machine_id: toStr(o.machine_id).trim(),
        weight_mode: validWeightModes.has(modeRaw) ? modeRaw : 'total',
        unit: validUnits.has(unitRaw) ? unitRaw : 'lbs',
        seat_height: toStr(o.seat_height).trim(),
        back_pad: toStr(o.back_pad).trim(),
        angle: toStr(o.angle).trim(),
        cable_height: toStr(o.cable_height).trim(),
        rack_height: toStr(o.rack_height).trim(),
        safety_height: toStr(o.safety_height).trim(),
        foot_pad: toStr(o.foot_pad).trim(),
        s1: toStr(o.s1).trim(),
        s2: toStr(o.s2).trim(),
        s3: toStr(o.s3).trim(),
        cue: toStr(o.cue).trim(),
        archived: toBool(o.archived),
      };
    })
    .filter((e) => e.exercise_id > 0 && e.name.length > 0);

  const routines: Routine[] = rowsToObjects(tabRows.routines)
    .map((o) => ({
      routine_id: toInt(o.routine_id),
      name: toStr(o.name).trim(),
      archived: toBool(o.archived),
    }))
    .filter((r) => r.routine_id > 0 && r.name.length > 0);

  const routineExercises: RoutineExercise[] = rowsToObjects(tabRows.routineExercises)
    .map((o) => ({
      routine_id: toInt(o.routine_id),
      exercise_id: toInt(o.exercise_id),
      sort_order: toInt(o.sort_order, 1),
      target_sets: toInt(o.target_sets, 4),
    }))
    .filter((re) => re.routine_id > 0 && re.exercise_id > 0);

  const sessions: WorkoutSession[] = rowsToObjects(tabRows.sessions)
    .map((o) => ({
      session_id: toInt(o.session_id),
      workout_date: toStr(o.workout_date).trim(),
      routine_id: toInt(o.routine_id),
      started_at: toStr(o.started_at).trim(),
      completed_at: toNullableStr(o.completed_at),
      notes: toStr(o.notes),
    }))
    .filter((s) => s.session_id > 0 && s.workout_date.length > 0);

  const sessionExercises: SessionExercise[] = rowsToObjects(tabRows.sessionExercises)
    .map((o) => {
      const src = toStr(o.source) as SessionExerciseSource;
      const st = toStr(o.status) as SessionExerciseStatus;
      return {
        session_id: toInt(o.session_id),
        exercise_id: toInt(o.exercise_id),
        source: validSources.has(src) ? src : 'routine',
        status: validStatuses.has(st) ? st : 'active',
        note: toStr(o.note),
      };
    })
    .filter((se) => se.session_id > 0 && se.exercise_id > 0);

  const sets: SetLog[] = rowsToObjects(tabRows.sets)
    .map((o) => ({
      set_id: toInt(o.set_id),
      session_id: toInt(o.session_id),
      workout_date: toStr(o.workout_date).trim(),
      routine_id: toInt(o.routine_id),
      exercise_id: toInt(o.exercise_id),
      set_number: toInt(o.set_number, 1),
      weight_entered: toNullableFloat(o.weight_entered),
      weight_total: toNullableFloat(o.weight_total),
      reps: toInt(o.reps, 0),
      to_failure: toBool(o.to_failure),
      could_do_more: toBool(o.could_do_more),
      injury: toBool(o.injury),
      started_at: toNullableStr(o.started_at),
      ended_at: toNullableStr(o.ended_at),
      set_duration_sec: toNullableInt(o.set_duration_sec),
      rest_duration_sec: toNullableInt(o.rest_duration_sec),
      logged_at: toStr(o.logged_at).trim(),
    }))
    .filter((s) => s.set_id > 0 && s.session_id > 0 && s.exercise_id > 0);

  return {
    exercises,
    routines,
    routineExercises,
    sessions,
    sessionExercises,
    sets,
  };
}

async function sheetsFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new GoogleAuthExpiredError();
    }
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) detail = errBody.error.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(`Google Sheets API error: ${detail}`);
  }
  return res;
}

export async function createWorkoutSpreadsheet(
  accessToken: string,
  title = 'Workout Tracker'
): Promise<RemoteSpreadsheetMeta> {
  const tabTitles = Object.values(SHEET_TABS);
  const res = await sheetsFetch(SHEETS_API, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: tabTitles.map((t, index) => ({
        properties: {
          title: t,
          index,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  };

  // Best-effort tag via Drive API so signing in on a new device auto-discovers this sheet
  try {
    await fetch(`${DRIVE_API}/${encodeURIComponent(data.spreadsheetId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appProperties: { app: 'workout-tracker' },
      }),
    });
  } catch {
    // Non-fatal if Drive API isn't enabled yet
  }

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    title: data.properties?.title || title,
  };
}

/**
 * Under the narrow `drive.file` scope, Drive `files.list` returns ONLY files created
 * or authorized by this app — enabling seamless cross-device sheet auto-discovery.
 */
export async function findExistingWorkoutSheet(
  accessToken: string
): Promise<RemoteSpreadsheetMeta | null> {
  try {
    const query = encodeURIComponent(
      "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
    );
    const res = await fetch(
      `${DRIVE_API}?q=${query}&orderBy=modifiedTime desc&pageSize=10&fields=files(id,name,webViewLink,appProperties)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      files?: Array<{
        id: string;
        name?: string;
        webViewLink?: string;
        appProperties?: Record<string, string>;
      }>;
    };
    const files = data.files ?? [];
    if (files.length === 0) return null;

    const preferred =
      files.find((f) => f.appProperties?.app === 'workout-tracker') ?? files[0];
    return {
      spreadsheetId: preferred.id,
      spreadsheetUrl:
        preferred.webViewLink || `https://docs.google.com/spreadsheets/d/${preferred.id}/edit`,
      title: preferred.name || 'Workout Tracker',
    };
  } catch {
    return null;
  }
}

export async function ensureSpreadsheetSchema(
  accessToken: string,
  spreadsheetId: string
): Promise<RemoteSpreadsheetMeta> {
  const metaRes = await sheetsFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );
  const meta = (await metaRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );
  const missingTabs = Object.values(SHEET_TABS).filter((t) => !existingTitles.has(t));

  if (missingTabs.length > 0) {
    await sheetsFetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: {
              properties: {
                title: t,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties?.title || 'Workout Sheet',
  };
}

export class GoogleSheetsStorageAdapter implements StorageAdapter {
  readonly name = 'Google Sheets';
  private readonly accessToken: string;
  private readonly spreadsheetId: string;

  constructor(accessToken: string, spreadsheetId: string) {
    this.accessToken = accessToken;
    this.spreadsheetId = spreadsheetId;
  }

  async pull(): Promise<WorkoutDatabase> {
    const keys = Object.keys(SHEET_TABS) as (keyof typeof SHEET_TABS)[];
    const query = keys
      .map((k) => `ranges=${encodeURIComponent(`${SHEET_TABS[k]}!A:Z`)}`)
      .join('&');

    const res = await sheetsFetch(
      `${SHEETS_API}/${encodeURIComponent(this.spreadsheetId)}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE`,
      this.accessToken
    );
    const body = (await res.json()) as {
      valueRanges?: Array<{ values?: unknown[][] }>;
    };

    const tabRows: Partial<Record<keyof typeof SHEET_TABS, unknown[][]>> = {};
    keys.forEach((k, idx) => {
      tabRows[k] = body.valueRanges?.[idx]?.values ?? [];
    });

    return parseSheetRowsToDatabase(tabRows);
  }

  async push(snapshot: WorkoutDatabase): Promise<void> {
    const serialized = serializeDatabaseToSheetRows(snapshot);
    const keys = Object.keys(SHEET_TABS) as (keyof typeof SHEET_TABS)[];

    await sheetsFetch(
      `${SHEETS_API}/${encodeURIComponent(this.spreadsheetId)}/values:batchClear`,
      this.accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          ranges: keys.map((k) => `${SHEET_TABS[k]}!A:Z`),
        }),
      }
    );

    await sheetsFetch(
      `${SHEETS_API}/${encodeURIComponent(this.spreadsheetId)}/values:batchUpdate`,
      this.accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: keys.map((k) => ({
            range: `${SHEET_TABS[k]}!A1`,
            values: serialized[k],
          })),
        }),
      }
    );
  }
}
