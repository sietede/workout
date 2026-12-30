# Workout Tracker Web App — Product Requirements Document (PRD)

> [!NOTE]
> **Status:** v1 Finalized (Ready for implementation or additional feature ideas)  
> **Repository:** [`sietede/workout`](https://github.com/sietede/workout)  
> **Reference Data:** Existing `Crunch` Google Spreadsheet (`Pull`, `Push 1`, `Push 2` active tabs; `Back`, `Chest`, `Sheet3` hidden tabs)

---

## 1. Vision & Goals

Replace the current Google Sheets workout tracker with a fast, **mobile-first web app** built for the gym floor that:
1. **Surfaces the right information at the right moment** — gym machine IDs and setup settings at a glance *before* lifting, then clears the screen so weight, reps, effort signals, and today's set list are front and center *while* logging.
2. **Captures richer training data effortlessly** — per-set weights (replacing the old negative-number workaround), reps, effort flags (`done to failure`, `could do more`), and automatic per-set timestamps (for rest-time analysis) without slowing down a workout.
3. **Keeps data open, user-owned, and AI-agent-ready** — backed by a portable storage layer that powers in-app insights while remaining directly readable outside the app by external scripts and AI agents for coaching, progression, and deload recommendations.

---

## 2. Insights from the Existing `Crunch` Spreadsheet

Inspecting the current spreadsheet revealed several real-world patterns that directly shape the app's design:

| Pattern Observed in `Crunch` | Real Examples | Design Implication |
| :--- | :--- | :--- |
| **3 active routines** (plus archived tabs) | `Pull`, `Push 1`, `Push 2` (hidden: `Back`, `Chest`, `Sheet3`) | Routines are selectable templates; support archiving old routines without losing history. |
| **Shared exercises across routines** | `Push 1` and `Push 2` share 5 of 6 exercises (`Overhead Press`, `Squat`, `Cable Shoulder`, `Pectoral Fly`, `Abs Roller`), swapping only `Chest Press` ↔ `MTS Chest Press`. | Exercises must be first-class reusable entities referenced by multiple routines. |
| **Target sets per exercise** | `Sets` column (`3` for Chest Press / Pectoral Fly / MTS Chest Press; `4` for all others) | Routine–exercise links should store a `target_sets` count so the UI can show progress (e.g., `Set 2 of 4`). |
| **Alphanumeric machine settings & cues** | `(5)`, `(4, 3)`, `(15-)`, `(15-, 6+)`, `(4, 2, D)`, `(3, XL, 5)`, and cue `(elbows)` | Setting values must be **short text strings** (not strictly integers), plus an optional setup/form cue field. |
| **Gym machine IDs** | `118`, `110`, `250`, `123`, `124` | Optional `machine_id` field displayed as a scannable badge during setup. |
| **Half-barbell weight convention** | `Deadlift: 115`, `Squat: 67.5`, `Chest Press: 70`, `Overhead Press: 35` (half bar + one-side plates) | Support an exercise-level `weight_mode` so you log the number you think in while analytics/agents still know the true total load (`2×`). |
| **Negative numbers for dropped weight** | `-153`, `-120`, `-35` | Replaced naturally by **per-set weight logging** (every set stores its exact weight). |
| **Non-standard pin-stack weights** | `131`, `143`, `148`, `153`, `7`, `10` | Numeric input must allow arbitrary values alongside quick `±2.5` / `±5` buttons. |
| **Skipped / injury entries** | `"Injury "` logged in a `Rear Deltoid` cell | Optional lightweight note/skip status per exercise in a session. |

---

## 3. Core User Flows

```mermaid
flowchart LR
    A["Home / Daily Session"] --> B["Select Routine\n(Pull, Push 1, Push 2...)"]
    B --> C["Routine Exercise List\n(Any order, set progress)"]
    C --> D["Exercise Setup Glance\n(Machine ID, Settings, Cue)"]
    D --> E["Active Set Logging\n(Weight, Reps, Effort, Today's Sets)"]
    E -->|Log Set + Timestamp| E
    E -->|Back to Routine| C
    C -->|Finish / Auto-save| F["Local Cache + Cloud/Sheets Sync"]
```

### 3.1 Start & Track Daily Workout Sessions
- **Daily Session View**: Defaults to today's date (with ability to browse or log past dates).
- **Routine Selection**: Pick from saved routines (e.g., `Pull`, `Push 1`, `Push 2`) using clean cards/buttons. If a session for today is already in progress, resume it immediately.
- **Ordered Exercise Checklist (with Out-of-Order Flexibility)**: Displays all exercises in the routine's **preferred sequence (`1, 2, 3…`)**:
  - Clearly highlights the **"Up Next"** incomplete exercise in sequence so it's effortless to follow your intended order.
  - Shows today's set progress (`0/4`, `2/4`, `✓ 4/4`, or `Skipped`) plus last session's max weight & compact **effort hint badge** (green `↑` when `Could do more`; red `🥵` when `Done to failure`) so you can anticipate weight adjustments walking up to the machine.
  - Any exercise can still be tapped out of order (e.g., if a machine is busy); once completed, the checklist preserves your routine order and highlights the next remaining exercise in sequence.
- **Busy-Gym & Injury Flexibility**:
  - **Add One-Off Exercise**: Add a substitute or extra exercise from the library to today's session without modifying the saved routine template.
  - **Skip with Optional Note**: Mark any routine exercise as `Skipped` with an optional short reason (e.g., `"Injury"`, `"Machine occupied"`), preserved in the session log for history and agent analysis.

### 3.2 Exercise Library & Machine Settings Management
Accessible from a dedicated **Exercises** section (independent of routine creation and hidden away from the main workout logging flow).
- **Create / Edit / Archive Exercise**:
  - **Name** (required, e.g., `Pectoral Fly`)
  - **Machine / Exercise ID** (optional short string, e.g., `110`)
  - **Weight Mode**:
    - `Total` (default — machine stacks, cables, etc.)
    - `Half Bar (1 side + ½ bar)` — user logs `115`, app stores `weight_entered = 115` and `weight_total = 230` (optional configurable bar weight, e.g., `45 lbs`, for future plate breakdown helpers)
    - `Per Hand` (dumbbells / unilateral)
    - `Bodyweight / Reps Only` (e.g., `Abs Roller`, logged purely by reps)
  - **Known Machine Settings** (all optional, stored as short text to support `4`, `15-`, `6+`, `D`, `XL`):
    - `Seat Height`
    - `Back / Chest Pad`
    - `Arm / Lever Angle`
    - `Cable / Pulley Height`
    - `Rack / J-Cup Height`
    - `Safety Pin Height`
    - `Foot / Leg Pad`
  - **Generic Settings**: `S1`, `S2`, `S3` (optional custom setting slots for machines whose adjustments don't fit known fields; can optionally accept a short custom label).
  - **Setup / Form Cue** (optional short text, e.g., `elbows`).
- **Sparse Display Rule**: Only settings with non-empty values are shown when viewing an exercise. Empty fields never take up screen space.

### 3.3 Routine Management
Accessible from a dedicated **Routines** section (secondary navigation, out of the way during active workouts).
- Create, edit, duplicate, or archive routines.
- Add exercises by selecting from the Exercise Library (with a quick **+ New Exercise** shortcut if the exercise doesn't exist yet).
- **Define Preferred Exercise Order**: Reorder exercises via drag-and-drop or move-up/down buttons (`sort_order`) to set the default sequence followed during workouts.
- Set **Target Sets** per exercise in the routine (e.g., `3` or `4`).

### 3.4 Smart Auto-Collapsing Setup Header & Last-Session Glance
- **Before Set 1 (when settings/ID/cue exist)**: Opening an exercise shows a high-contrast **Setup Glance card** at the top displaying the Machine ID badge (`#110`), only configured settings (`Seat: 4 · Angle: 5`), and setup cue (`elbows`) directly above the Set 1 logging controls — no extra "Start" page tap required.
- **Auto-Collapse**: As soon as Set 1 is logged (or the user taps to collapse it), the card smoothly collapses into a single compact pill in the top header (`#110 · Settings ▾`). Returning to an exercise with ≥1 set logged today (or an exercise with zero configured settings) opens directly in the clean collapsed state while keeping settings 1 tap away.
- **Unobtrusive Last-Session Glance Strip**: Immediately below the header sits a compact, single-line summary of the **last time this exercise was done in the same routine** (e.g., `Last Dec 27 · Max 120×10 · 3 sets 🥵 ▾`). Tapping the strip expands it inline to show every set from that prior session (`#1 120×10`, `#2 120×9`, `#3 115×8 🥵`) for quick decision-making without cluttering the screen.
- **Pre-Population Rules**:
  - **Set 1**: Pre-fills weight with the **maximum weight** from the last session of this exercise in the same routine, and reps with the reps achieved at that max weight (for `Bodyweight / Reps Only` exercises like `Abs Roller`, pre-fills with the **maximum reps** from last session).
  - **Sets 2+**: Pre-fills weight and reps from the **immediately preceding set logged today**.

### 3.5 Proposed Set Logging UI & Dual-Stopwatch State Machine

To support both a **rest stopwatch** (between sets) and an **active-set stopwatch** (Time Under Tension while lifting) without ever blocking you if you forget to tap Start, the logging screen operates as a lightweight 3-state machine:

```mermaid
stateDiagram-v2
    [*] --> ReadyResting
    ReadyResting --> ActiveSet : Tap "▶ Start Set"\n(captures rest_duration,\nstarts set stopwatch)
    ReadyResting --> ReadyResting : Tap "Quick Log"\n(saves set immediately,\nrestarts rest stopwatch)
    ActiveSet --> ConfirmSet : Tap "■ End Set"\n(locks set_duration,\nIMMEDIATELY starts rest stopwatch)
    ActiveSet --> ReadyResting : Tap "Cancel"\n(resumes rest stopwatch)
    ConfirmSet --> ReadyResting : Tap "✓ Save Set"\n(commits weight, reps, effort\n+ both durations)
```

#### Key Ergonomic Rules
1. **Rest Timer Starts on `■ End Set` (Not on `Save`)**: The moment you rack the bar and tap **`■ End Set`**, the active set stopwatch locks (`set_duration_sec`) and the **Rest Stopwatch immediately starts counting from `00:00`**. That way you can take 5–10 seconds to adjust reps (e.g., `10 → 9`) and tap an effort flag (`🥵 Failure` / `↑ Could do more`) without losing accurate rest time.
2. **Never Blocks Retroactive Logging**: If you forget to tap `▶ Start Set` before lifting, a secondary **`Quick Log`** action right beside it logs the set in 1 tap (leaving `set_duration_sec = null` and restarting the rest stopwatch).
3. **Distinct Color Coding for the Two Stopwatches**:
   - **Rest Stopwatch** (`Ready / Resting` & `Confirm` states): Calm cool blue/slate (`⏱ Rest 01:24`) so it stays informative without feeling stressful.
   - **Active Set Stopwatch** (`Active Set` state): High-visibility warm amber/emerald (`● Lifting 00:34`) so you can tell at a glance that a set is actively being timed.
4. **Effort Indicators (Mutually Exclusive)**:
   - **`Could do more`**: Green up-arrow pill (rendered with a crisp green `↑` icon / emerald badge so it is unmistakably green across iOS & Android rather than blue `⬆️`).
   - **`Done to failure`**: Red pill with **`🥵`** inside a soft red badge.
   - Tapping one clears the other; neither selected = normal/on-target set.

#### Proposed Mobile Screen Layout (390px Phone Viewport)

```text
┌─────────────────────────────────────────┐
│ ← Pull     Pectoral Fly     [#110 ⚙ ▾]  │  ← Collapsed settings pill (auto-open before Set 1)
│ Last Dec 27 · Max 120×10 · 3 sets 🥵  ▾ │  ← Tappable 1-line last-session glance
├─────────────────────────────────────────┤
│  SET 2 OF 3           ⏱ REST  01:24     │  ← Calm Rest timer (turns to "● LIFTING 00:34" when active)
├─────────────────────────────────────────┤
│  WEIGHT (lbs)                           │
│  ┌────┐ ┌──────┐ ┌────────┐ ┌──────┐ ┌────┐ │
│  │ -5 │ │ -2.5 │ │  120   │ │ +2.5 │ │ +5 │ │  ← Hidden for Bodyweight/Reps exercises
│  └────┘ └──────┘ └────────┘ └──────┘ └────┘ │
│                                         │
│  REPS                                   │
│           ┌────┐ ┌────────┐ ┌────┐      │
│           │ -1 │ │   10   │ │ +1 │      │
│           └────┘ └────────┘ └────┘      │
│                                         │
│  HOW DID IT FEEL? (optional)            │
│  ┌──────────────────┐ ┌───────────────┐ │
│  │ 🟢 ↑ Could do more│ │ 🔴 🥵 Failure │ │  ← Mutually exclusive pills
│  └──────────────────┘ └───────────────┘ │
├─────────────────────────────────────────┤
│  TODAY'S SETS                           │
│  #1   120 lbs × 10          36s   ✎     │  ← Tap any row to edit/delete
├─────────────────────────────────────────┤
│  ┌─────────────────────────┐ ┌────────┐ │  ← Sticky bottom thumb bar:
│  │      ▶  START SET       │ │ Quick  │ │    • Ready:   [ ▶ START SET ] [ Quick Log ]
│  └─────────────────────────┘ └────────┘ │    • Active:  [   ■ END SET  (00:34)   ] (Cancel)
└─────────────────────────────────────────┘    • Confirm: [  ✓ SAVE SET  (36s)     ] (Rest: 00:08)
```

---

## 4. Data Model

Designed to be normalized, unambiguous for analytics/AI agents, and directly mappable to a 6-tab Google Sheet.

```mermaid
erDiagram
    ROUTINE ||--o{ ROUTINE_EXERCISE : contains
    EXERCISE ||--o{ ROUTINE_EXERCISE : included_in
    ROUTINE ||--o{ WORKOUT_SESSION : template_for
    WORKOUT_SESSION ||--o{ SESSION_EXERCISE : tracks
    EXERCISE ||--o{ SESSION_EXERCISE : referenced_by
    WORKOUT_SESSION ||--o{ SET_LOG : records
    EXERCISE ||--o{ SET_LOG : logged_for

    EXERCISE {
        int exercise_id PK
        string name
        string machine_id
        string weight_mode "total | half_bar | per_hand | bodyweight"
        string unit "lbs | kg"
        string seat_height
        string back_pad
        string angle
        string cable_height
        string rack_height
        string safety_height
        string foot_pad
        string s1
        string s2
        string s3
        string cue
        boolean archived
    }

    ROUTINE {
        int routine_id PK
        string name
        boolean archived
    }

    ROUTINE_EXERCISE {
        int routine_id FK
        int exercise_id FK
        int sort_order
        int target_sets
    }

    WORKOUT_SESSION {
        int session_id PK
        date workout_date
        int routine_id FK
        datetime started_at
        datetime completed_at
        string notes
    }

    SESSION_EXERCISE {
        int session_id FK
        int exercise_id FK
        string source "routine | adhoc"
        string status "active | completed | skipped"
        string note "e.g. Injury, Machine occupied"
    }

    SET_LOG {
        int set_id PK
        int session_id FK
        date workout_date
        int routine_id FK
        int exercise_id FK
        int set_number
        float weight_entered
        float weight_total
        int reps
        boolean to_failure
        boolean could_do_more
        boolean injury
        datetime started_at
        datetime ended_at
        int set_duration_sec
        int rest_duration_sec
        datetime logged_at
    }
```

> [!TIP]
> **Why sequential integer IDs (`1, 2, 3…`) + self-contained `SET_LOG`?**  
> - **Clean Sheets & AI-agent efficiency**: Short integer IDs (`exercise_id = 4`, `set_id = 47`) are far easier to read, filter, and cross-reference in Google Sheets than 36-character UUIDs, and consume fewer tokens when analyzed by AI agents. To protect against the rare edge case of creating rows offline on two devices simultaneously before syncing, the sync engine automatically rebases any colliding unsynced local integer ID (and its local FK references) to `remote_max_id + 1` before writing to Sheets.
> - **Zero-join set analysis**: Denormalizing `workout_date` and `routine_id` alongside `weight_entered`, `weight_total`, `started_at`, `ended_at`, `set_duration_sec`, `rest_duration_sec`, and `logged_at` lets human users and external AI agents analyze progression, volume, time-under-tension, and rest pacing by reading a single `Sets` tab. For `bodyweight` exercises (e.g., `Abs Roller`), weight fields remain blank/`null`.

---

## 5. Hosting, Storage & AI-Agent Access Architecture (Locked In: Option A)

- **Hosting**: Static PWA deployed via GitHub Actions to **GitHub Pages** (`https://sietede.github.io/workout/`), installable to iOS/Android home screens for native-like fullscreen use.
- **Local-First Primary Cache**: **IndexedDB** stores the entire state on-device so every set logs in `<50ms` and works reliably in zero-reception gym basements.
- **BYO Cloud Backup & Agent Interface (Google Sheets)**:
  - Browser authenticates via **Google Identity Services (OAuth 2.0)** using a free Google Cloud OAuth Client ID (Testing mode supports up to 100 allowlisted users with zero verification overhead).
  - Each user either clicks **"Create Workout Sheet"** (auto-provisions the 6 tabs with headers and column formatting) or **"Link Existing Sheet"** (parses an existing app-formatted spreadsheet by URL/ID).
  - **Tabs**: `Exercises`, `Routines`, `RoutineExercises`, `Sessions`, `SessionExercises`, `Sets`.
  - Background sync queue flushes pending IndexedDB mutations to Google Sheets automatically when online, with a subtle header sync indicator (`Synced ✓` / `Syncing…` / `Offline — N pending`).
- **Extensible Storage Adapter**: All reads/writes go through a clean TypeScript `StorageAdapter` interface so future backends (e.g., Firebase/Supabase) can be plugged in without rewriting UI code.

---

## 6. Legacy Migration (`Crunch` Sheet)

**Deferred / Not Required for V1.** Users will create exercises and routines cleanly inside the app; the `Crunch` spreadsheet serves purely as the requirements benchmark to ensure 100% coverage of all current workouts (machines, rack positions, half-barbell weights, shared exercises across routines, and reps-only movements like `Abs Roller`).

---

## 7. Non-Functional Requirements

- **Mobile-First Ergonomics**: Designed primarily for 375px–430px phone viewports with large tap targets (≥44px), numeric keypads (`inputmode="decimal"` / `"numeric"`), and dark-mode friendly gym readability.
- **Offline Resilience**: Full workout logging (including stopwatches and IndexedDB persistence) works offline; queued changes automatically sync when connectivity returns.
- **Screen Wake Lock (Nice-to-Have in V1)**: Use the browser Screen Wake Lock API during an active set stopwatch so the phone screen doesn't dim/lock mid-set.
- **Performance**: Logging a set feels instantaneous (<50ms UI feedback); never blocks on a network round-trip.
- **Data Portability**: One-click JSON/CSV export of all tables in addition to live Google Sheets sync.

---

## 8. Out of Scope for V1 (Planned Future Enhancements)

- In-app analytics dashboard (progression charts, estimated 1RM, rest-time & time-under-tension distributions, volume per muscle group)
- Configurable countdown rest alarm / vibration alert (V1 ships a count-up rest stopwatch)
- Barbell plate-loading visual calculator (leveraging `half_bar` mode)
- In-app AI coach / progression suggestions
- Superset / circuit grouping

---

## 9. Finalized Decisions (PRD v1)

- **Hosting & Storage**: **Option A** — GitHub Pages (`sietede.github.io/workout/`) + Local-First PWA (IndexedDB) + BYO Google Sheets (6 structured tabs: `Exercises`, `Routines`, `RoutineExercises`, `Sessions`, `SessionExercises`, `Sets`).
- **Primary Keys**: Sequential **integer IDs (`1, 2, 3…`)** for human/agent readability in Google Sheets, with automatic sync-time ID rebasing if two offline devices ever collide.
- **Routine Exercise Order**: Each routine defines a **preferred sequence (`sort_order`)** shown numbered with an **"Up Next"** highlight, while still allowing out-of-order logging when machines are busy.
- **Setup Glance UX**: **Smart Auto-Collapsing Setup Header** (auto-open before Set 1 when settings exist, auto-collapses into a header pill once Set 1 is logged).
- **Set 1 Pre-population**: **Max weight** (and matching reps; or max reps for `Bodyweight / Reps Only`) from the **last time that exercise was done in the same routine**, paired with an unobtrusive tappable last-session summary strip.
- **Effort Hints**: Mutually exclusive toggles — **Green `↑` badge** (`Could do more`) and **Red `🥵` badge** (`Done to failure`) — shown both inside the exercise view and as compact badges on the routine checklist.
- **Weight Modes**: `Total`, `Half Bar`, `Per Hand`, `Bodyweight / Reps Only` (e.g., `Abs Roller`).
- **Busy-Gym Flexibility**: Support one-off ad-hoc exercises and marking routine exercises `Skipped` with optional notes (e.g., `"Injury"`).
- **Dual-Stopwatch Set Flow**: **`▶ Start Set` → `■ End Set` (immediately starts Rest Stopwatch) → adjust reps/effort → `✓ Save Set`**, plus a 1-tap **`Quick Log`** fallback for untimed sets.
- **Legacy Import**: Not needed for V1.
