# Workout — Gym Workout Tracker

Fast, offline-first mobile PWA for gym-floor workout logging with machine setup cues, dual rest & active-set stopwatches, and bring-your-own Google Sheets backup for human inspection and AI-agent analysis.

**Live App:** https://sietede.github.io/workout/

## Key Features
- **Daily Sessions & Ordered Routines**: Select a routine (`Pull`, `Push 1`, `Push 2`, etc.) with your preferred exercise order and an **Up Next** highlight, while letting you log exercises out of order, add one-off exercises, or mark exercises `Skipped` with a note (e.g., `Injury`, `Machine occupied`).
- **Smart Auto-Collapsing Setup Glance**: Displays Machine ID, only configured settings (`Seat`, `Pad`, `Angle`, `Cable`, `Rack`, `Safety`, `Foot`, `S1–S3`), and form cues before Set 1, then collapses into a single header pill once you start logging.
- **Dual-Stopwatch Set Logging**: Count-up **Rest Stopwatch** + **`▶ Start Set` → `■ End Set` → `✓ Save Set`** active-set stopwatch (rest timer begins the instant you tap `End Set`), plus 1-tap **`Quick Log`** for untimed sets.
- **Weight Modes & Pre-Population**: Supports `Total`, `Half Bar` (½ bar + 1 side, auto-computing `2×` total load), `Per Hand`, and `Bodyweight / Reps Only`. Set 1 pre-populates from the **max** of your last session in the same routine; Sets 2+ pre-populate from today's previous set.
- **Effort Hints**: Mutually exclusive **Green `↑` (Could do more)** and **Red `🥵` (To failure)** flags surfaced on the next session.
- **Local-First + BYO Google Sheets**: Saves instantaneously to IndexedDB offline and syncs 6 structured integer-PK tabs (`Exercises`, `Routines`, `RoutineExercises`, `Sessions`, `SessionExercises`, `Sets`) to your own Google Sheet, plus 1-click CSV & JSON export.

## Local Development

```bash
npm install
npm test
npm run dev
npm run build
```

See [docs/PRD.md](./docs/PRD.md) for the full Product Requirements Document.
