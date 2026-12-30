import React, { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  formatShortDate,
  getLastRoutineExerciseSkip,
  getLastRoutineExerciseSummary,
  getLocalDateIso,
  getUpNextExerciseId,
  type SessionExerciseItem,
} from '../domain/workoutLogic';
import { useModalBackButton } from '../hooks/useAppNavigation';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { type Exercise, WEIGHT_MODE_LABELS } from '../types/models';

interface TodayViewProps {
  selectedDate: string;
  onChangeDate: (isoDate: string) => void;
  activeSessionId: number | null;
  pickingRoutine: boolean;
  onSelectSession: (sessionId: number | null) => void;
  onOpenRoutinePicker: (currentSessionId: number | null) => void;
  onCloseRoutinePicker: () => void;
  onOpenExerciseLogger: (
    sessionId: number,
    exerciseId: number,
    options?: { replaceActiveModal?: boolean }
  ) => void;
  onGoToRoutines: () => void;
}

function shiftDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return getLocalDateIso(dt);
}

export const TodayView: React.FC<TodayViewProps> = ({
  selectedDate,
  onChangeDate,
  activeSessionId,
  pickingRoutine,
  onSelectSession,
  onOpenRoutinePicker,
  onCloseRoutinePicker,
  onOpenExerciseLogger,
  onGoToRoutines,
}) => {
  const {
    db,
    startOrResumeSession,
    addAdhocExerciseToSession,
    setSessionExerciseSkip,
  } = useWorkoutStore();

  const [showAdhocModal, setShowAdhocModal] = useState(false);
  const [adhocQuery, setAdhocQuery] = useState('');
  const [skipModalExercise, setSkipModalExercise] = useState<Exercise | null>(null);
  const [skipNote, setSkipNote] = useState('');

  useModalBackButton(skipModalExercise !== null, () => setSkipModalExercise(null));
  useModalBackButton(showAdhocModal, () => setShowAdhocModal(false));

  const exMap = useMemo(
    () => new Map(db.exercises.map((e) => [e.exercise_id, e])),
    [db.exercises]
  );

  const activeRoutines = useMemo(
    () => db.routines.filter((r) => !r.archived).sort((a, b) => a.routine_id - b.routine_id),
    [db.routines]
  );

  const sessionsForDate = useMemo(
    () =>
      db.sessions
        .filter((s) => s.workout_date === selectedDate)
        .sort((a, b) => b.session_id - a.session_id),
    [db.sessions, selectedDate]
  );

  // Resolve which session to show for this date
  const currentSession = useMemo(() => {
    if (pickingRoutine) return null;
    if (activeSessionId) {
      const match = sessionsForDate.find((s) => s.session_id === activeSessionId);
      if (match) return match;
    }
    return sessionsForDate[0] ?? null;
  }, [activeSessionId, pickingRoutine, sessionsForDate]);

  const currentRoutine = useMemo(
    () =>
      currentSession
        ? db.routines.find((r) => r.routine_id === currentSession.routine_id) ?? null
        : null,
    [currentSession, db.routines]
  );

  const checklistItems = useMemo<SessionExerciseItem[]>(() => {
    if (!currentSession) return [];

    const routineLinks = db.routineExercises
      .filter((re) => re.routine_id === currentSession.routine_id)
      .sort((a, b) => a.sort_order - b.sort_order);

    const sessionExMap = new Map(
      db.sessionExercises
        .filter((se) => se.session_id === currentSession.session_id)
        .map((se) => [se.exercise_id, se])
    );

    const setsByEx = new Map<number, number>();
    for (const set of db.sets) {
      if (set.session_id === currentSession.session_id) {
        setsByEx.set(set.exercise_id, (setsByEx.get(set.exercise_id) ?? 0) + 1);
      }
    }

    const items: SessionExerciseItem[] = [];
    const seen = new Set<number>();

    for (const link of routineLinks) {
      const exercise = exMap.get(link.exercise_id);
      if (!exercise) continue;
      seen.add(exercise.exercise_id);
      const se = sessionExMap.get(exercise.exercise_id);
      const completedSets = setsByEx.get(exercise.exercise_id) ?? 0;
      const status =
        se?.status === 'skipped'
          ? 'skipped'
          : completedSets >= link.target_sets
            ? 'completed'
            : 'active';

      items.push({
        exercise,
        source: 'routine',
        sortOrder: link.sort_order,
        targetSets: link.target_sets,
        completedSets,
        status,
        note: se?.note ?? '',
        lastSummary: getLastRoutineExerciseSummary(
          exercise.exercise_id,
          currentSession.routine_id,
          currentSession.session_id,
          db.sessions,
          db.sets
        ),
        lastSkip: getLastRoutineExerciseSkip(
          exercise.exercise_id,
          currentSession.routine_id,
          currentSession.session_id,
          db.sessions,
          db.sessionExercises
        ),
      });
    }

    // Append any ad-hoc exercises added to today's session
    let adhocOrder = items.length + 1;
    for (const se of sessionExMap.values()) {
      if (seen.has(se.exercise_id)) continue;
      const exercise = exMap.get(se.exercise_id);
      if (!exercise) continue;
      seen.add(exercise.exercise_id);
      const completedSets = setsByEx.get(exercise.exercise_id) ?? 0;
      items.push({
        exercise,
        source: 'adhoc',
        sortOrder: adhocOrder++,
        targetSets: 3,
        completedSets,
        status: se.status === 'skipped' ? 'skipped' : completedSets >= 3 ? 'completed' : 'active',
        note: se.note,
        lastSummary: getLastRoutineExerciseSummary(
          exercise.exercise_id,
          currentSession.routine_id,
          currentSession.session_id,
          db.sessions,
          db.sets
        ),
        lastSkip: getLastRoutineExerciseSkip(
          exercise.exercise_id,
          currentSession.routine_id,
          currentSession.session_id,
          db.sessions,
          db.sessionExercises
        ),
      });
    }

    return items;
  }, [currentSession, db.routineExercises, db.sessionExercises, db.sessions, db.sets, exMap]);

  const upNextId = useMemo(() => getUpNextExerciseId(checklistItems), [checklistItems]);

  const availableAdhocExercises = useMemo(() => {
    const existingIds = new Set(checklistItems.map((i) => i.exercise.exercise_id));
    const q = adhocQuery.trim().toLowerCase();
    return db.exercises
      .filter((e) => !e.archived && !existingIds.has(e.exercise_id))
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.machine_id.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [adhocQuery, checklistItems, db.exercises]);

  const isToday = selectedDate === getLocalDateIso();

  const totalSetsLoggedToday = checklistItems.reduce((sum, i) => sum + i.completedSets, 0);
  const completedCount = checklistItems.filter((i) => i.status === 'completed').length;

  return (
    <section className="stack-md" aria-label="Daily Workout">
      {/* Date Strip */}
      <div className="date-bar">
        <button
          id="prev-day-btn"
          type="button"
          className="btn--icon"
          aria-label="Previous day"
          onClick={() => {
            onSelectSession(null);
            onChangeDate(shiftDate(selectedDate, -1));
          }}
        >
          <ChevronLeft size={18} />
        </button>

        <div className="date-input-wrap">
          <input
            id="workout-date-picker"
            type="date"
            className="date-input"
            value={selectedDate}
            onChange={(e) => {
              if (!e.target.value) return;
              onSelectSession(null);
              onChangeDate(e.target.value);
            }}
          />
          {isToday && <span className="badge badge--upnext">Today</span>}
        </div>

        <button
          id="next-day-btn"
          type="button"
          className="btn--icon"
          aria-label="Next day"
          onClick={() => {
            onSelectSession(null);
            onChangeDate(shiftDate(selectedDate, 1));
          }}
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Routine Picker State */}
      {!currentSession ? (
        <div className="stack-md">
          <div className="page-header">
            <div>
              <h1 className="page-title">Start Workout</h1>
              <p className="page-subtitle">
                Select a routine for {isToday ? 'today' : formatShortDate(selectedDate)}
              </p>
            </div>
            {sessionsForDate.length > 0 && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={onCloseRoutinePicker}
              >
                Back to session
              </button>
            )}
          </div>

          {activeRoutines.length === 0 ? (
            <div className="empty-state">
              <ListChecks size={32} color="var(--text-muted)" />
              <h2 className="empty-state-title">Set up your first routine</h2>
              <p className="empty-state-desc">
                Create routines like Pull, Push 1, or Push 2 in the Routines tab, then come back
                here to start logging your day.
              </p>
              <button
                id="empty-go-routines-btn"
                type="button"
                className="btn btn--primary"
                onClick={onGoToRoutines}
              >
                Go to Routines
              </button>
            </div>
          ) : (
            <div className="routine-picker-list">
              {activeRoutines.map((rt) => {
                const links = db.routineExercises
                  .filter((re) => re.routine_id === rt.routine_id)
                  .sort((a, b) => a.sort_order - b.sort_order);
                const preview = links
                  .slice(0, 4)
                  .map((l) => exMap.get(l.exercise_id)?.name)
                  .filter(Boolean)
                  .join(' · ');
                const existingToday = sessionsForDate.find((s) => s.routine_id === rt.routine_id);

                return (
                  <button
                    key={rt.routine_id}
                    id={`pick-routine-${rt.routine_id}`}
                    type="button"
                    className="routine-pick-card"
                    onClick={() => {
                      const session = startOrResumeSession(selectedDate, rt.routine_id);
                      onSelectSession(session.session_id);
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <span className="routine-pick-title">{rt.name}</span>
                        <span className="badge badge--neutral">{links.length} exercises</span>
                        {existingToday && <span className="badge badge--upnext">In progress</span>}
                      </div>
                      {preview && (
                        <p className="routine-pick-meta" style={{ marginBottom: 0 }}>
                          {preview}
                          {links.length > 4 ? ` +${links.length - 4} more` : ''}
                        </p>
                      )}
                    </div>
                    <ChevronRight size={20} color="var(--text-muted)" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Active Session Ordered Checklist */
        <div className="stack-md">
          <div className="page-header">
            <div>
              <div className="row-wrap" style={{ gap: 8 }}>
                <h1 className="page-title">{currentRoutine?.name ?? 'Workout'}</h1>
                <span className="badge badge--neutral badge--mono">
                  {completedCount}/{checklistItems.length} done
                </span>
              </div>
              <p className="page-subtitle">
                {totalSetsLoggedToday} {totalSetsLoggedToday === 1 ? 'set' : 'sets'} logged · Tap
                any exercise to log (out-of-order OK)
              </p>
            </div>
            <button
              id="switch-routine-btn"
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => onOpenRoutinePicker(currentSession.session_id)}
            >
              Switch
            </button>
          </div>

          {sessionsForDate.length > 1 && (
            <div className="row-wrap">
              {sessionsForDate.map((sess) => {
                const rName =
                  db.routines.find((r) => r.routine_id === sess.routine_id)?.name ??
                  `Session #${sess.session_id}`;
                return (
                  <button
                    key={sess.session_id}
                    type="button"
                    className={`btn btn--sm ${
                      sess.session_id === currentSession.session_id
                        ? 'btn--primary'
                        : 'btn--secondary'
                    }`}
                    onClick={() => onSelectSession(sess.session_id)}
                  >
                    {rName}
                  </button>
                );
              })}
            </div>
          )}

          <div className="stack-sm">
            {checklistItems.map((item, idx) => {
              const isUpNext = item.exercise.exercise_id === upNextId;
              const isDone = item.status === 'completed';
              const isSkipped = item.status === 'skipped';
              const isBodyweight = item.exercise.weight_mode === 'bodyweight';

              return (
                <div
                  key={item.exercise.exercise_id}
                  className={`checklist-item ${
                    isUpNext
                      ? 'checklist-item--upnext'
                      : isDone
                        ? 'checklist-item--done'
                        : isSkipped
                          ? 'checklist-item--skipped'
                          : ''
                  }`}
                >
                  <button
                    id={`session-exercise-${item.exercise.exercise_id}`}
                    type="button"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      flex: 1,
                      minWidth: 0,
                      textAlign: 'left',
                    }}
                    onClick={() =>
                      onOpenExerciseLogger(currentSession.session_id, item.exercise.exercise_id)
                    }
                  >
                    <span
                      className={`order-index ${
                        isDone ? 'order-index--done' : isUpNext ? 'order-index--upnext' : ''
                      }`}
                    >
                      {isDone ? <Check size={14} /> : isSkipped ? <Ban size={13} /> : idx + 1}
                    </span>

                    <div className="checklist-main">
                      <div className="checklist-name-row">
                        <span className="checklist-name">{item.exercise.name}</span>
                        {item.exercise.machine_id && (
                          <span className="badge badge--machine">#{item.exercise.machine_id}</span>
                        )}
                        {isUpNext && <span className="badge badge--upnext">Up Next</span>}
                        {item.source === 'adhoc' && (
                          <span className="badge badge--neutral">One-off</span>
                        )}
                      </div>

                      <div className="checklist-sub">
                        {isSkipped ? (
                          <span className="badge badge--skipped">
                            Skipped
                            {item.note
                              ? item.note.toLowerCase().includes('injury')
                                ? ` · 🩹 ${item.note}`
                                : ` · ${item.note}`
                              : ''}
                          </span>
                        ) : (
                          <>
                            {item.lastSkip && (
                              <span
                                className="badge badge--injury"
                                title="Skipped in the last session of this routine"
                              >
                                Skipped {formatShortDate(item.lastSkip.workoutDate)}
                                {item.lastSkip.note
                                  ? item.lastSkip.note.toLowerCase().includes('injury')
                                    ? ` · 🩹 ${item.lastSkip.note}`
                                    : ` · ${item.lastSkip.note}`
                                  : ''}
                              </span>
                            )}
                            {item.lastSummary ? (
                              <span className="mono">
                                Last:{' '}
                                {isBodyweight
                                  ? `${item.lastSummary.maxReps} reps`
                                  : `${item.lastSummary.maxWeight ?? 0} ${item.exercise.unit} × ${
                                      item.lastSummary.repsAtMaxWeight
                                    }`}
                              </span>
                            ) : !item.lastSkip ? (
                              <span>First time in this routine</span>
                            ) : null}

                            {item.lastSummary?.effortHint === 'more' && (
                              <span
                                className="badge badge--more"
                                title="Last time: felt easy (could do more)"
                              >
                                ↑ Easy
                              </span>
                            )}
                            {item.lastSummary?.effortHint === 'failure' && (
                              <span
                                className="badge badge--failure"
                                title="Last time: done to failure"
                              >
                                🥵 Failure
                              </span>
                            )}
                            {item.lastSummary?.hadInjury && (
                              <span
                                className="badge badge--injury"
                                title="Last time: lighter weight lifted due to injury"
                              >
                                🩹 Injury
                              </span>
                            )}
                            {item.exercise.weight_mode === 'half_bar' && (
                              <span className="text-muted">
                                · {WEIGHT_MODE_LABELS.half_bar.badge}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="checklist-right">
                    <span className={`sets-progress ${isDone ? 'sets-progress--done' : ''}`}>
                      {item.completedSets}/{item.targetSets}
                    </span>

                    {isSkipped ? (
                      <button
                        type="button"
                        className="btn--icon"
                        aria-label={`Restore ${item.exercise.name}`}
                        title="Restore exercise"
                        onClick={() =>
                          setSessionExerciseSkip(
                            currentSession.session_id,
                            item.exercise.exercise_id,
                            false
                          )
                        }
                      >
                        <RotateCcw size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn--icon"
                        aria-label={`Skip ${item.exercise.name}`}
                        title="Skip exercise with optional note"
                        onClick={() => {
                          setSkipModalExercise(item.exercise);
                          setSkipNote(item.note || 'Injury');
                        }}
                      >
                        <SkipForward size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            id="add-adhoc-exercise-btn"
            type="button"
            className="btn btn--secondary btn--full"
            onClick={() => {
              setAdhocQuery('');
              setShowAdhocModal(true);
            }}
          >
            <Plus size={16} />
            Add One-Off Exercise to Today
          </button>
        </div>
      )}

      {/* Skip Exercise Modal */}
      {skipModalExercise && currentSession && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="skip-modal-title">
          <form
            className="modal-panel"
            onSubmit={(e) => {
              e.preventDefault();
              setSessionExerciseSkip(
                currentSession.session_id,
                skipModalExercise.exercise_id,
                true,
                skipNote
              );
              setSkipModalExercise(null);
            }}
          >
            <div className="row-between">
              <h2 id="skip-modal-title" className="page-title" style={{ fontSize: '1.1rem' }}>
                Skip {skipModalExercise.name}
              </h2>
              <button
                type="button"
                className="btn--icon"
                onClick={() => setSkipModalExercise(null)}
                aria-label="Close skip dialog"
              >
                <X size={18} />
              </button>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="skip-note-input">
                Reason / Note (optional)
              </label>
              <input
                id="skip-note-input"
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
                onClick={() => setSkipModalExercise(null)}
              >
                Cancel
              </button>
              <button id="confirm-skip-btn" type="submit" className="btn btn--primary" style={{ flex: 1 }}>
                Mark Skipped
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add One-Off Exercise Modal */}
      {showAdhocModal && currentSession && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="adhoc-modal-title">
          <div className="modal-panel">
            <div className="row-between">
              <h2 id="adhoc-modal-title" className="page-title" style={{ fontSize: '1.1rem' }}>
                Add One-Off Exercise
              </h2>
              <button
                type="button"
                className="btn--icon"
                onClick={() => setShowAdhocModal(false)}
                aria-label="Close add exercise dialog"
              >
                <X size={18} />
              </button>
            </div>
            <p className="field-hint">
              Adds an exercise to today&apos;s session only without changing your saved routine.
            </p>
            <input
              className="input"
              type="search"
              placeholder="Search exercise library..."
              value={adhocQuery}
              onChange={(e) => setAdhocQuery(e.target.value)}
              autoFocus
            />
            {availableAdhocExercises.length === 0 ? (
              <p className="field-hint">No additional exercises available in your library.</p>
            ) : (
              <div className="stack-sm" style={{ maxHeight: 280, overflowY: 'auto' }}>
                {availableAdhocExercises.map((ex) => (
                  <button
                    key={ex.exercise_id}
                    type="button"
                    className="routine-pick-card"
                    style={{ padding: '12px 14px' }}
                    onClick={() => {
                      addAdhocExerciseToSession(currentSession.session_id, ex.exercise_id);
                      onOpenExerciseLogger(currentSession.session_id, ex.exercise_id, {
                        replaceActiveModal: true,
                      });
                      setShowAdhocModal(false);
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong>{ex.name}</strong>
                      {ex.machine_id && <span className="badge badge--machine">#{ex.machine_id}</span>}
                    </div>
                    <Plus size={16} color="var(--accent-amber)" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
