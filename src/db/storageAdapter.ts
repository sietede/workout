import type { WorkoutDatabase } from '../types/models';

export interface RemoteSpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
}

/**
 * StorageAdapter abstraction so the app can sync with Google Sheets today
 * and optionally plug in other backends (e.g., Firebase/Supabase) later
 * without changing UI components.
 */
export interface StorageAdapter {
  readonly name: string;
  pull(): Promise<WorkoutDatabase>;
  push(snapshot: WorkoutDatabase): Promise<void>;
}
