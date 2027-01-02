import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  computeTotalWeight,
  formatCompactDuration,
  formatShortDate,
  getExerciseConfiguredSettings,
  getLastRoutineExerciseSkip,
  getLastRoutineExerciseSummary,
  getNextSetPrefill,
  hasSetupInfo,
} from '../domain/workoutLogic';
import { useModalBackButton } from '../hooks/useAppNavigation';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { type SetLog, WEIGHT_MODE_LABELS } from '../types/models';

interface SetLoggerViewProps {
  sessionId: number;
  exerciseId: number;
  setupExpanded: boolean;
  onSetSetupExpanded: (expanded: boolean) => void;
  onOpenAnalytics: () => void;
  onBack: () => void;
}

function formatSkipLabel(workoutDate: string, note: string): string {
  const dateLabel = formatShortDate(workoutDate);
  const trimmed = note.trim();
  if (!trimmed) return `Skipped ${dateLabel}`;
  const isInjury = trimmed.toLowerCase().includes('injury');
  return isInjury ? `Skipped ${dateLabel} · 🩹 ${trimmed}` : `Skipped ${dateLabel} · ${trimmed}`;
}

export const SetLoggerView: React.FC<SetLoggerViewProps> = ({
  sessionId,
  exerciseId,
  setupExpanded,
  onSetSetupExpanded,
  onOpenAnalytics,
  onBack,
}) => {
  const { db, logSet, updateSet, deleteSet, setSessionExerciseSkip } = useWorkoutStore();

  const session = db.sessions.find((s) => s.session_id === sessionId);
  const exercise = db.exercises.find((e) => e.exercise_id === exerciseId);

  const targetSets = useMemo(() => {
    if (!session) return 4;
    const link = db.routineExercises.find(
      (re) => re.routine_id === session.routine_id && re.exercise_id === exerciseId
    );
    return link?.target_sets ?? 3;
  }, [db.routineExercises, exerciseId, session]);

  const todaySets = useMemo(
    () =>
      db.sets
        .filter((s) => s.session_id === sessionId && s.exercise_id === exerciseId)
        .sort((a, b) => a.set_number - b.set_number || a.set_id - b.set_id),
    [db.sets, exerciseId, sessionId]
  );

  const todaySessionExercise = useMemo(
    () =>
      db.sessionExercises.find(
        (se) => se.session_id === sessionId && se.exercise_id === exerciseId
      ) ?? null,
    [db.sessionExercises, exerciseId, sessionId]
  );

  const lastSummary = useMemo(() => {
    if (!session) return null;
    return getLastRoutineExerciseSummary(
      exerciseId,
      session.routine_id,
      sessionId,
      db.sessions,
      db.sets
    );
  }, [db.sessions, db.sets, exerciseId, session, sessionId]);

  const lastSkip = useMemo(() => {
    if (!session) return null;
    return getLastRoutineExerciseSkip(
      exerciseId,
      session.routine_id,
      sessionId,
      db.sessions,
      db.sessionExercises
    );
  }, [db.sessionExercises, db.sessions, exerciseId, session, sessionId]);

  const configuredSettings = useMemo(
    () => (exercise ? getExerciseConfiguredSettings(exercise) : []),
    [exercise]
  );
  const exerciseHasSetup = exercise ? hasSetupInfo(exercise) : false;
  const isBodyweight = exercise?.weight_mode === 'bodyweight';

  const [lastSessionExpanded, setLastSessionExpanded] = useState(false);

  // Form inputs (pre-populated)
  const initialPrefill = useMemo(() => {
    if (!exercise || !session) {
      return { weight: 0 as number | null, reps: 10, source: 'default' as const };
    }
    return getNextSetPrefill(
      exercise,
      session.routine_id,
      session.session_id,
      todaySets,
      db.sessions,
      db.sets
    );
  }, [db.sessions, db.sets, exercise, session, todaySets]);

  const [weightStr, setWeightStr] = useState<string>(() =>
    initialPrefill.weight === null ? '' : String(initialPrefill.weight)
  );
  const [repsStr, setRepsStr] = useState<string>(() => String(initialPrefill.reps));
  const [toFailure, setToFailure] = useState(false);
  const [couldDoMore, setCouldDoMore] = useState(false);
  // Sticky per exercise across sets in the current workout: stays on once enabled until toggled off
  const [injury, setInjury] = useState<boolean>(() =>
    todaySets.length > 0 ? Boolean(todaySets[todaySets.length - 1].injury) : false
  );

  // Split-button popover for logging an extra set after reaching targetSets
  const [extraSetMenuOpen, setExtraSetMenuOpen] = useState(false);
  const splitBtnRef = useRef<HTMLDivElement | null>(null);

  // Edit set modal state
  const [editingSet, setEditingSet] = useState<SetLog | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editReps, setEditReps] = useState('');
  const [editFailure, setEditFailure] = useState(false);
  const [editMore, setEditMore] = useState(false);
  const [editInjury, setEditInjury] = useState(false);

  // Skip whole exercise modal state
  const [showSkipModal, setShowSkipModal] = useState(false);
  const [skipNote, setSkipNote] = useState('');

  useModalBackButton(editingSet !== null, () => setEditingSet(null));
  useModalBackButton(showSkipModal, () => setShowSkipModal(false));

  useEffect(() => {
    if (!extraSetMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (splitBtnRef.current && !splitBtnRef.current.contains(e.target as Node)) {
        setExtraSetMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExtraSetMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [extraSetMenuOpen]);

  if (!session || !exercise) {
    return (
      <div className="empty-state">
        <p className="empty-state-desc">Exercise or workout session not found.</p>
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          Back to Workout
        </button>
      </div>
    );
  }

  const parsedWeight = isBodyweight
    ? null
    : Number.isNaN(Number.parseFloat(weightStr))
      ? 0
      : Number.parseFloat(weightStr);
  const parsedReps = Math.max(0, Number.parseInt(repsStr, 10) || 0);
  const computedTotal = computeTotalWeight(parsedWeight, exercise.weight_mode);

  const adjustWeight = (delta: number) => {
    const current = Number.parseFloat(weightStr) || 0;
    const next = Math.max(0, Math.round((current + delta) * 100) / 100);
    setWeightStr(String(next));
  };

  const adjustReps = (delta: number) => {
    const current = Number.parseInt(repsStr, 10) || 0;
    setRepsStr(String(Math.max(0, current + delta)));
  };

  const handleLogSet = () => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    // Silently compute rest interval from previous logged set today (for offline/Sheets analysis)
    let restSec: number | null = null;
    if (todaySets.length > 0) {
      const prevSet = todaySets[todaySets.length - 1];
      const prevTs = Date.parse(prevSet.logged_at || prevSet.ended_at || '');
      if (!Number.isNaN(prevTs)) {
        restSec = Math.max(0, Math.round((now - prevTs) / 1000));
      }
    }

    logSet({
      session_id: session.session_id,
      routine_id: session.routine_id,
      exercise_id: exercise.exercise_id,
      workout_date: session.workout_date,
      weight_entered: parsedWeight,
      reps: parsedReps,
      to_failure: toFailure,
      could_do_more: couldDoMore,
      injury,
      started_at: null,
      ended_at: nowIso,
      set_duration_sec: null,
      rest_duration_sec: restSec,
    });

    // Auto-collapse setup card once a set is logged
    onSetSetupExpanded(false);
    setExtraSetMenuOpen(false);
    // Reset Easy/Failure for the next set while keeping weight, reps, AND injury sticky!
    setToFailure(false);
    setCouldDoMore(false);
  };

  const openEditSetModal = (set: SetLog) => {
    setEditingSet(set);
    setEditWeight(set.weight_entered === null ? '' : String(set.weight_entered));
    setEditReps(String(set.reps));
    setEditFailure(set.to_failure);
    setEditMore(set.could_do_more);
    setEditInjury(Boolean(set.injury));
  };

  const currentSetNumber = todaySets.length + 1;
  const targetReached = todaySets.length >= targetSets;
  const isSkippedToday = todaySessionExercise?.status === 'skipped';

  return (
    <section className="stack-md" aria-label={`Logging ${exercise.name}`}>
      {/* Smart Auto-Collapsing Setup Glance Card (toggle lives in fixed top bar) */}
      {exerciseHasSetup && setupExpanded && (
        <div id="setup-glance-card" className="setup-card">
          <div className="row-between">
            <span className="section-label" style={{ margin: 0 }}>
              Machine Setup Glance
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              style={{ minHeight: 28, padding: '0 8px' }}
              onClick={() => onSetSetupExpanded(false)}
            >
              Hide
            </button>
          </div>

          <div className="setup-chips">
            {exercise.machine_id && (
              <div className="setup-chip">
                <span className="setup-chip-label">Machine</span>
                <span className="setup-chip-val">#{exercise.machine_id}</span>
              </div>
            )}
            {configuredSettings.map((setting) => (
              <div className="setup-chip" key={setting.key}>
                <span className="setup-chip-label">{setting.label}</span>
                <span className="setup-chip-val">{setting.value}</span>
              </div>
            ))}
          </div>

          {exercise.cue && (
            <div className="cue-note">
              <strong style={{ color: 'var(--text-primary)' }}>Cue:</strong> {exercise.cue}
            </div>
          )}
        </div>
      )}

      {/* Prior Session Skip Notice (if skipped in most recent session of this routine) */}
      {lastSkip && (
        <div id="last-skip-banner" className="last-session-strip" role="status">
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="badge badge--injury">
              {formatSkipLabel(lastSkip.workoutDate, lastSkip.note)}
            </span>
            <span className="text-muted">in last session</span>
          </div>
        </div>
      )}

      {/* Unobtrusive Tappable Last-Session Glance Strip */}
      {lastSummary && (
        <div id="last-session-strip" className="last-session-strip">
          <button
            type="button"
            className="last-session-trigger"
            aria-expanded={lastSessionExpanded}
            onClick={() => setLastSessionExpanded((v) => !v)}
          >
            <div className="row-wrap" style={{ gap: 6 }}>
              <span>Last ({formatShortDate(lastSummary.workoutDate)}):</span>
              <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                {isBodyweight
                  ? `Max ${lastSummary.maxReps} reps`
                  : `Max ${lastSummary.maxWeight ?? 0} ${exercise.unit} × ${
                      lastSummary.repsAtMaxWeight
                    }`}
              </strong>
              <span className="text-muted">· {lastSummary.sets.length} sets</span>
              {lastSummary.effortHint === 'more' && (
                <span className="badge badge--more">↑ Easy</span>
              )}
              {lastSummary.effortHint === 'failure' && (
                <span className="badge badge--failure">🥵 Failure</span>
              )}
              {lastSummary.hadInjury && <span className="badge badge--injury">🩹 Injury</span>}
            </div>
            {lastSessionExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {lastSessionExpanded && (
            <div className="last-session-expanded">
              <div className="row-wrap" style={{ gap: 6, width: '100%' }}>
                {lastSummary.sets.map((s) => (
                  <span key={s.set_id} className="last-set-chip">
                    #{s.set_number}{' '}
                    {isBodyweight ? `${s.reps} reps` : `${s.weight_entered ?? 0}×${s.reps}`}
                    {s.could_do_more && <span style={{ color: 'var(--accent-green)' }}>↑</span>}
                    {s.to_failure && <span>🥵</span>}
                    {s.injury && <span>🩹</span>}
                  </span>
                ))}
              </div>
              <button
                id="logger-view-history-btn"
                type="button"
                className="analytics-inline-link"
                onClick={onOpenAnalytics}
              >
                <TrendingUp size={13} />
                View full progress history →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Front-and-Center Set Inputs Card */}
      <div className="surface-card stack-md">
        <div className="row-between">
          <span className="set-counter-label">
            {targetReached
              ? `Completed (${todaySets.length}/${targetSets} sets)`
              : `Set ${currentSetNumber} of ${targetSets}`}
          </span>
          {targetReached ? (
            <span className="badge badge--done">Target reached ✓</span>
          ) : (
            <span className="badge badge--neutral badge--mono">
              {todaySets.length}/{targetSets} logged
            </span>
          )}
        </div>

        {!isBodyweight && (
          <div className="stepper-block">
            <div className="stepper-header">
              <label className="section-label" htmlFor="weight-input" style={{ margin: 0 }}>
                Weight ({exercise.unit})
              </label>
              {exercise.weight_mode !== 'total' && (
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {WEIGHT_MODE_LABELS[exercise.weight_mode].badge}
                  {computedTotal !== null ? ` · Total ${computedTotal} ${exercise.unit}` : ''}
                </span>
              )}
            </div>

            <div className="weight-row">
              <button
                id="weight-minus-5"
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(-5)}
              >
                -5
              </button>
              <button
                id="weight-minus-2-5"
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(-2.5)}
              >
                -2.5
              </button>
              <input
                id="weight-input"
                type="number"
                inputMode="decimal"
                step="any"
                className="big-num-input"
                value={weightStr}
                onChange={(e) => setWeightStr(e.target.value)}
                aria-label={`Weight in ${exercise.unit}`}
              />
              <button
                id="weight-plus-2-5"
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(2.5)}
              >
                +2.5
              </button>
              <button
                id="weight-plus-5"
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(5)}
              >
                +5
              </button>
            </div>
          </div>
        )}

        <div className="stepper-block">
          <div className="stepper-header">
            <label className="section-label" htmlFor="reps-input" style={{ margin: 0 }}>
              Repetitions
            </label>
            {isBodyweight && (
              <span className="badge badge--neutral">Bodyweight / Reps Only</span>
            )}
          </div>
          <div className="reps-row">
            <button
              id="reps-minus-1"
              type="button"
              className="step-btn"
              onClick={() => adjustReps(-1)}
            >
              -1
            </button>
            <input
              id="reps-input"
              type="number"
              inputMode="numeric"
              min={0}
              className="big-num-input"
              value={repsStr}
              onChange={(e) => setRepsStr(e.target.value)}
              aria-label="Repetitions"
            />
            <button
              id="reps-plus-1"
              type="button"
              className="step-btn"
              onClick={() => adjustReps(1)}
            >
              +1
            </button>
          </div>
        </div>

        <div className="stepper-block">
          <span className="section-label" style={{ margin: 0 }}>
            Set Notes (optional)
          </span>
          <div className="effort-grid">
            <button
              id="toggle-could-do-more"
              type="button"
              className={`effort-btn ${couldDoMore ? 'effort-btn--more-active' : ''}`}
              aria-pressed={couldDoMore}
              onClick={() => {
                setCouldDoMore((prev) => {
                  const next = !prev;
                  if (next) {
                    setToFailure(false);
                    setInjury(false);
                  }
                  return next;
                });
              }}
            >
              <span className="effort-arrow-green" aria-hidden="true">
                ↑
              </span>
              <span>Easy</span>
            </button>

            <button
              id="toggle-to-failure"
              type="button"
              className={`effort-btn ${toFailure ? 'effort-btn--failure-active' : ''}`}
              aria-pressed={toFailure}
              onClick={() => {
                setToFailure((prev) => {
                  const next = !prev;
                  if (next) {
                    setCouldDoMore(false);
                    setInjury(false);
                  }
                  return next;
                });
              }}
            >
              <span aria-hidden="true" style={{ fontSize: '1.05rem' }}>
                🥵
              </span>
              <span>Failure</span>
            </button>

            <button
              id="toggle-injury"
              type="button"
              className={`effort-btn ${injury ? 'effort-btn--injury-active' : ''}`}
              aria-pressed={injury}
              title="Lighter weight lifted due to injury (stays on for next set)"
              onClick={() => {
                setInjury((prev) => {
                  const next = !prev;
                  if (next) {
                    setCouldDoMore(false);
                    setToFailure(false);
                  }
                  return next;
                });
              }}
            >
              <span aria-hidden="true" style={{ fontSize: '1.05rem' }}>
                🩹
              </span>
              <span>Injury</span>
            </button>
          </div>
        </div>
      </div>

      {/* Today's Completed Sets List */}
      <div className="stack-sm">
        <div className="row-between">
          <span className="section-label" style={{ margin: 0 }}>
            Today&apos;s Sets ({todaySets.length})
          </span>
        </div>

        {todaySets.length === 0 ? (
          <div className="stack-sm">
            <p className="field-hint">
              No sets logged for {exercise.name} yet today.
            </p>
            {isSkippedToday ? (
              <div className="logged-set-row">
                <span className="badge badge--skipped">
                  Skipped today
                  {todaySessionExercise?.note ? ` · ${todaySessionExercise.note}` : ''}
                </span>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() =>
                    setSessionExerciseSkip(session.session_id, exercise.exercise_id, false)
                  }
                >
                  <RotateCcw size={14} />
                  Restore
                </button>
              </div>
            ) : (
              <button
                id="logger-skip-exercise-btn"
                type="button"
                className="btn btn--secondary btn--sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => {
                  setSkipNote('Injury');
                  setShowSkipModal(true);
                }}
              >
                <Ban size={14} />
                Skip exercise today (Injury / Busy)
              </button>
            )}
          </div>
        ) : (
          <div className="stack-sm">
            {todaySets.map((set) => (
              <div key={set.set_id} className="logged-set-row">
                <div className="logged-set-main">
                  <span className="logged-set-num">#{set.set_number}</span>
                  <span className="logged-set-val">
                    {isBodyweight
                      ? `${set.reps} reps`
                      : `${set.weight_entered ?? 0} ${exercise.unit} × ${set.reps}`}
                  </span>
                  {set.could_do_more && <span className="badge badge--more">↑ Easy</span>}
                  {set.to_failure && <span className="badge badge--failure">🥵 Failure</span>}
                  {set.injury && <span className="badge badge--injury">🩹 Injury</span>}
                  {set.set_duration_sec !== null && (
                    <span className="logged-set-dur">
                      {formatCompactDuration(set.set_duration_sec)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="btn--icon"
                  aria-label={`Edit set ${set.set_number}`}
                  onClick={() => openEditSetModal(set)}
                >
                  <Pencil size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sticky Bottom Thumb Action Bar */}
      <div className="sticky-action-bar">
        {!targetReached ? (
          <button
            id="log-set-btn"
            type="button"
            className="btn btn--primary sticky-primary"
            onClick={handleLogSet}
          >
            <Check size={18} />
            Log Set {currentSetNumber}
          </button>
        ) : (
          <div className="split-btn-wrap" ref={splitBtnRef}>
            {extraSetMenuOpen && (
              <div id="extra-set-popover" className="split-popover" role="menu">
                <button
                  id="log-extra-set-btn"
                  type="button"
                  role="menuitem"
                  className="split-popover-item"
                  onClick={handleLogSet}
                >
                  <Plus size={16} color="var(--accent-amber)" />
                  Log Set {currentSetNumber} (Extra Set)
                </button>
              </div>
            )}

            <div className="split-btn-group">
              <button
                id="back-to-routine-btn"
                type="button"
                className="split-btn-main"
                onClick={onBack}
              >
                <ArrowLeft size={18} />
                Back to Routine
              </button>
              <button
                id="extra-set-menu-btn"
                type="button"
                className="split-btn-trigger"
                aria-label="Extra set options"
                aria-haspopup="menu"
                aria-expanded={extraSetMenuOpen}
                onClick={() => setExtraSetMenuOpen((v) => !v)}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  aria-hidden="true"
                  style={{
                    transform: extraSetMenuOpen ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.15s ease',
                  }}
                >
                  <path d="M6 3L11 9H1L6 3Z" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Skip Exercise Modal */}
      {showSkipModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logger-skip-modal-title"
        >
          <form
            className="modal-panel"
            onSubmit={(e) => {
              e.preventDefault();
              setSessionExerciseSkip(session.session_id, exercise.exercise_id, true, skipNote);
              setShowSkipModal(false);
              onBack();
            }}
          >
            <div className="row-between">
              <h2
                id="logger-skip-modal-title"
                className="page-title"
                style={{ fontSize: '1.1rem' }}
              >
                Skip {exercise.name}
              </h2>
              <button
                type="button"
                className="btn--icon"
                onClick={() => setShowSkipModal(false)}
                aria-label="Close skip dialog"
              >
                <X size={18} />
              </button>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="logger-skip-note-input">
                Reason / Note (optional)
              </label>
              <input
                id="logger-skip-note-input"
                className="input"
                type="text"
                placeholder="e.g. Injury, Machine occupied"
                value={skipNote}
                onChange={(e) => setSkipNote(e.target.value)}
                autoFocus
              />
              <div className="row-wrap" style={{ marginTop: 4 }}>
                {['Injury', 'Machine occupied', 'Out of time'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`btn btn--sm ${
                      skipNote === preset ? 'btn--primary' : 'btn--secondary'
                    }`}
                    onClick={() => setSkipNote(preset)}
                  >
                    {preset === 'Injury' ? '🩹 Injury' : preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="row-between">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setShowSkipModal(false)}
              >
                Cancel
              </button>
              <button
                id="logger-confirm-skip-btn"
                type="submit"
                className="btn btn--primary"
                style={{ flex: 1 }}
              >
                Mark Skipped
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit / Delete Logged Set Modal */}
      {editingSet && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-set-title"
        >
          <form
            className="modal-panel"
            onSubmit={(e) => {
              e.preventDefault();
              updateSet(editingSet.set_id, {
                weight_entered: isBodyweight ? null : Number.parseFloat(editWeight) || 0,
                reps: Number.parseInt(editReps, 10) || 0,
                to_failure: editFailure,
                could_do_more: editMore,
                injury: editInjury,
              });
              setEditingSet(null);
            }}
          >
            <div className="row-between">
              <h2 id="edit-set-title" className="page-title" style={{ fontSize: '1.1rem' }}>
                Edit Set #{editingSet.set_number}
              </h2>
              <button
                type="button"
                className="btn--icon"
                onClick={() => setEditingSet(null)}
                aria-label="Close edit set modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className={isBodyweight ? '' : 'grid-2'}>
              {!isBodyweight && (
                <div className="field">
                  <label className="field-label" htmlFor="edit-set-weight">
                    Weight ({exercise.unit})
                  </label>
                  <input
                    id="edit-set-weight"
                    className="input mono"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={editWeight}
                    onChange={(e) => setEditWeight(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="edit-set-reps">
                  Reps
                </label>
                <input
                  id="edit-set-reps"
                  className="input mono"
                  type="number"
                  inputMode="numeric"
                  value={editReps}
                  onChange={(e) => setEditReps(e.target.value)}
                />
              </div>
            </div>

            <div className="effort-grid">
              <button
                type="button"
                className={`effort-btn ${editMore ? 'effort-btn--more-active' : ''}`}
                onClick={() => {
                  setEditMore((v) => {
                    const next = !v;
                    if (next) {
                      setEditFailure(false);
                      setEditInjury(false);
                    }
                    return next;
                  });
                }}
              >
                <span className="effort-arrow-green">↑</span>
                Easy
              </button>
              <button
                type="button"
                className={`effort-btn ${editFailure ? 'effort-btn--failure-active' : ''}`}
                onClick={() => {
                  setEditFailure((v) => {
                    const next = !v;
                    if (next) {
                      setEditMore(false);
                      setEditInjury(false);
                    }
                    return next;
                  });
                }}
              >
                <span>🥵</span>
                Failure
              </button>
              <button
                type="button"
                className={`effort-btn ${editInjury ? 'effort-btn--injury-active' : ''}`}
                aria-pressed={editInjury}
                onClick={() => {
                  setEditInjury((v) => {
                    const next = !v;
                    if (next) {
                      setEditMore(false);
                      setEditFailure(false);
                    }
                    return next;
                  });
                }}
              >
                <span>🩹</span>
                Injury
              </button>
            </div>

            <div className="row-between" style={{ marginTop: 4 }}>
              <button
                type="button"
                className="btn btn--secondary"
                style={{ color: 'var(--text-failure)' }}
                onClick={() => {
                  deleteSet(editingSet.set_id);
                  setEditingSet(null);
                }}
              >
                <Trash2 size={16} />
                Delete
              </button>
              <button type="submit" className="btn btn--primary" style={{ flex: 1 }}>
                Update Set
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
