import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Play,
  Settings2,
  Square,
  Timer,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  computeTotalWeight,
  formatCompactDuration,
  formatDurationClock,
  formatShortDate,
  getExerciseConfiguredSettings,
  getLastRoutineExerciseSummary,
  getNextSetPrefill,
  hasSetupInfo,
} from '../domain/workoutLogic';
import { useWakeLock } from '../hooks/useWakeLock';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { type SetLog, WEIGHT_MODE_LABELS } from '../types/models';

type TimerPhase = 'ready' | 'active' | 'confirm';

interface SetLoggerViewProps {
  sessionId: number;
  exerciseId: number;
  onBack: () => void;
}

export const SetLoggerView: React.FC<SetLoggerViewProps> = ({
  sessionId,
  exerciseId,
  onBack,
}) => {
  const { db, logSet, updateSet, deleteSet } = useWorkoutStore();

  const session = db.sessions.find((s) => s.session_id === sessionId);
  const exercise = db.exercises.find((e) => e.exercise_id === exerciseId);
  const routine = session
    ? db.routines.find((r) => r.routine_id === session.routine_id)
    : undefined;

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

  const configuredSettings = useMemo(
    () => (exercise ? getExerciseConfiguredSettings(exercise) : []),
    [exercise]
  );
  const exerciseHasSetup = exercise ? hasSetupInfo(exercise) : false;
  const isBodyweight = exercise?.weight_mode === 'bodyweight';

  // Smart Auto-Collapsing Setup Header:
  // Auto-open before Set 1 when settings/ID/cue exist; auto-collapsed once >=1 set logged today.
  const [setupExpanded, setSetupExpanded] = useState<boolean>(
    () => exerciseHasSetup && todaySets.length === 0
  );
  const [lastSessionExpanded, setLastSessionExpanded] = useState(false);

  // Form inputs (pre-populated)
  const initialPrefill = useMemo(() => {
    if (!exercise || !session) return { weight: 0 as number | null, reps: 10, source: 'default' as const };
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

  // Dual-Stopwatch 3-state machine
  const [phase, setPhase] = useState<TimerPhase>('ready');
  const [activeStartedAtMs, setActiveStartedAtMs] = useState<number | null>(null);
  const [pendingEndedAtMs, setPendingEndedAtMs] = useState<number | null>(null);
  const [capturedSetDurationSec, setCapturedSetDurationSec] = useState<number | null>(null);
  const [capturedRestDurationSec, setCapturedRestDurationSec] = useState<number | null>(null);

  // Rest timer anchor: defaults to the last set's ended_at (if sets already logged today)
  const [restAnchorMs, setRestAnchorMs] = useState<number | null>(() => {
    if (todaySets.length === 0) return null;
    const lastSet = todaySets[todaySets.length - 1];
    const ts = lastSet.ended_at ?? lastSet.logged_at;
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? null : parsed;
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [editingSet, setEditingSet] = useState<SetLog | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editReps, setEditReps] = useState('');
  const [editFailure, setEditFailure] = useState(false);
  const [editMore, setEditMore] = useState(false);
  const [editInjury, setEditInjury] = useState(false);

  // Keep screen awake during an active lifting stopwatch
  useWakeLock(phase === 'active');

  // 250ms tick whenever any stopwatch is active
  useEffect(() => {
    if (phase !== 'active' && restAnchorMs === null) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [phase, restAnchorMs]);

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

  const restElapsedSec =
    restAnchorMs !== null ? Math.max(0, Math.floor((nowMs - restAnchorMs) / 1000)) : 0;
  const activeElapsedSec =
    activeStartedAtMs !== null ? Math.max(0, Math.floor((nowMs - activeStartedAtMs) / 1000)) : 0;

  const handleStartSet = () => {
    const now = Date.now();
    const restSec =
      restAnchorMs !== null ? Math.max(0, Math.round((now - restAnchorMs) / 1000)) : null;
    setCapturedRestDurationSec(restSec);
    setActiveStartedAtMs(now);
    setPendingEndedAtMs(null);
    setCapturedSetDurationSec(null);
    setNowMs(now);
    setPhase('active');
  };

  const handleCancelActiveSet = () => {
    setActiveStartedAtMs(null);
    setCapturedRestDurationSec(null);
    setPhase('ready');
  };

  const handleEndSet = () => {
    const now = Date.now();
    const setDur =
      activeStartedAtMs !== null ? Math.max(1, Math.round((now - activeStartedAtMs) / 1000)) : null;
    setPendingEndedAtMs(now);
    setCapturedSetDurationSec(setDur);
    // CRITICAL UX RULE: Rest Stopwatch starts IMMEDIATELY on End Set (not on Save)
    setRestAnchorMs(now);
    setNowMs(now);
    setPhase('confirm');
  };

  const commitSet = (timed: boolean) => {
    const now = Date.now();
    const restSec = timed
      ? capturedRestDurationSec
      : restAnchorMs !== null
        ? Math.max(0, Math.round((now - restAnchorMs) / 1000))
        : null;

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
      started_at: timed && activeStartedAtMs ? new Date(activeStartedAtMs).toISOString() : null,
      ended_at:
        timed && pendingEndedAtMs
          ? new Date(pendingEndedAtMs).toISOString()
          : new Date(now).toISOString(),
      set_duration_sec: timed ? capturedSetDurationSec : null,
      rest_duration_sec: restSec,
    });

    // Auto-collapse setup header once Set 1 is logged
    setSetupExpanded(false);
    // Reset effort flags for the next set while keeping weight, reps, AND injury sticky!
    setToFailure(false);
    setCouldDoMore(false);

    if (!timed) {
      setRestAnchorMs(now);
      setNowMs(now);
    }

    setActiveStartedAtMs(null);
    setPendingEndedAtMs(null);
    setCapturedSetDurationSec(null);
    setCapturedRestDurationSec(null);
    setPhase('ready');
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

  return (
    <section className="stack-md" aria-label={`Logging ${exercise.name}`}>
      {/* Header Row with Smart Collapsible Setup Pill */}
      <div className="logger-header">
        <div className="logger-title-wrap">
          <button
            id="logger-back-btn"
            type="button"
            className="btn--icon"
            aria-label={`Back to ${routine?.name ?? 'routine'}`}
            onClick={onBack}
          >
            <ArrowLeft size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="logger-title">{exercise.name}</h1>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {routine?.name ?? 'Workout'}
              {exercise.weight_mode !== 'total' &&
                ` · ${WEIGHT_MODE_LABELS[exercise.weight_mode].badge}`}
            </div>
          </div>
        </div>

        {exerciseHasSetup && (
          <button
            id="toggle-setup-btn"
            type="button"
            className="settings-pill-btn"
            aria-expanded={setupExpanded}
            onClick={() => setSetupExpanded((v) => !v)}
          >
            <Settings2 size={14} color="var(--accent-amber)" />
            {exercise.machine_id ? `#${exercise.machine_id}` : 'Setup'}
            {setupExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>

      {/* Smart Auto-Collapsing Setup Glance Card (only shown when expanded & has configured setup) */}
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
              onClick={() => setSetupExpanded(false)}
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

      {/* Unobtrusive Tappable Last-Session Glance Strip */}
      {lastSummary && (
        <button
          id="last-session-strip"
          type="button"
          className="last-session-strip"
          aria-expanded={lastSessionExpanded}
          onClick={() => setLastSessionExpanded((v) => !v)}
        >
          <div className="row-between">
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
                <span className="badge badge--more">↑ More</span>
              )}
              {lastSummary.effortHint === 'failure' && (
                <span className="badge badge--failure">🥵 Failure</span>
              )}
              {lastSummary.hadInjury && <span className="badge badge--injury">🩹 Injury</span>}
            </div>
            {lastSessionExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </div>

          {lastSessionExpanded && (
            <div className="last-session-expanded">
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
          )}
        </button>
      )}

      {/* Dual-Stopwatch & Set Counter Banner */}
      <div
        className={`timer-strip ${
          phase === 'active'
            ? 'timer-strip--active'
            : phase === 'confirm'
              ? 'timer-strip--confirm'
              : ''
        }`}
      >
        <div>
          <div className="set-counter-label">
            Set {currentSetNumber} of {targetSets}
          </div>
          {phase === 'confirm' && capturedSetDurationSec !== null && (
            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-green)' }}>
              Set: {formatCompactDuration(capturedSetDurationSec)} · confirm &amp; save
            </div>
          )}
        </div>

        {phase === 'active' ? (
          <div id="active-stopwatch" className="timer-readout timer-readout--active">
            <span className="live-dot" />
            <span>LIFTING {formatDurationClock(activeElapsedSec)}</span>
          </div>
        ) : (
          <div
            id="rest-stopwatch"
            className={`timer-readout ${
              phase === 'confirm' ? 'timer-readout--confirm' : 'timer-readout--rest'
            }`}
          >
            <Timer size={16} />
            <span>
              {restAnchorMs !== null ? `REST ${formatDurationClock(restElapsedSec)}` : 'READY'}
            </span>
          </div>
        )}
      </div>

      {/* Main Front-and-Center Set Inputs Card */}
      <div className="surface-card stack-md">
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
            Set Notes (optional — mutually exclusive)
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
              <span>Could do more</span>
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
              <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                🥵
              </span>
              <span>To failure</span>
            </button>
          </div>

          <button
            id="toggle-injury"
            type="button"
            className={`effort-btn injury-toggle-btn ${injury ? 'effort-btn--injury-active' : ''}`}
            aria-pressed={injury}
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
            <span className="row-wrap" style={{ gap: 8 }}>
              <span aria-hidden="true" style={{ fontSize: '1.05rem' }}>
                🩹
              </span>
              <span>Injury (lighter weight)</span>
            </span>
            <span className={`badge ${injury ? 'badge--injury' : 'badge--neutral'}`}>
              {injury ? 'On · sticky' : 'Sticky'}
            </span>
          </button>
        </div>
      </div>

      {/* Today's Completed Sets List */}
      <div>
        <div className="row-between" style={{ marginBottom: 8 }}>
          <span className="section-label" style={{ margin: 0 }}>
            Today&apos;s Sets ({todaySets.length})
          </span>
          {todaySets.length >= targetSets && (
            <span className="badge badge--done">Target reached ✓</span>
          )}
        </div>

        {todaySets.length === 0 ? (
          <p className="field-hint">
            No sets logged for {exercise.name} yet today. Tap <strong>Start Set</strong> to time
            your set, or <strong>Quick Log</strong> to log right away.
          </p>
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
                  {set.could_do_more && <span className="badge badge--more">↑ More</span>}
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

      {/* Sticky Bottom Thumb Action Bar (3-state machine) */}
      <div className="sticky-action-bar">
        {phase === 'ready' && (
          <>
            <button
              id="start-set-btn"
              type="button"
              className="btn btn--primary sticky-primary"
              onClick={handleStartSet}
            >
              <Play size={18} fill="currentColor" />
              Start Set {currentSetNumber}
            </button>
            <button
              id="quick-log-btn"
              type="button"
              className="btn btn--secondary sticky-secondary"
              onClick={() => commitSet(false)}
              title="Log set immediately without timing"
            >
              <Zap size={16} />
              Quick Log
            </button>
          </>
        )}

        {phase === 'active' && (
          <>
            <button
              id="end-set-btn"
              type="button"
              className="btn btn--danger sticky-primary"
              onClick={handleEndSet}
            >
              <Square size={16} fill="currentColor" />
              End Set ({formatDurationClock(activeElapsedSec)})
            </button>
            <button
              id="cancel-set-timer-btn"
              type="button"
              className="btn btn--secondary sticky-secondary"
              onClick={handleCancelActiveSet}
            >
              Cancel
            </button>
          </>
        )}

        {phase === 'confirm' && (
          <>
            <button
              id="save-set-btn"
              type="button"
              className="btn btn--green sticky-primary"
              onClick={() => commitSet(true)}
            >
              <Check size={18} />
              Save Set {currentSetNumber}
              {capturedSetDurationSec !== null
                ? ` (${formatCompactDuration(capturedSetDurationSec)})`
                : ''}
            </button>
            <button
              type="button"
              className="btn btn--secondary sticky-secondary"
              onClick={() => setPhase('ready')}
            >
              Discard
            </button>
          </>
        )}
      </div>

      {/* Edit / Delete Logged Set Modal */}
      {editingSet && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-set-title">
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
                Could do more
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
                To failure
              </button>
            </div>

            <button
              type="button"
              className={`effort-btn injury-toggle-btn ${editInjury ? 'effort-btn--injury-active' : ''}`}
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
              <span className="row-wrap" style={{ gap: 8 }}>
                <span>🩹</span>
                <span>Injury (lighter weight)</span>
              </span>
              <span className={`badge ${editInjury ? 'badge--injury' : 'badge--neutral'}`}>
                {editInjury ? 'On' : 'Off'}
              </span>
            </button>

            <div className="row-between" style={{ marginTop: 4 }}>
              <button
                type="button"
                className="btn btn--secondary"
                style={{ color: '#fca5a5' }}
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
