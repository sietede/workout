import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useModalBackButton } from '../hooks/useAppNavigation';
import { type RoutineExerciseInput, useWorkoutStore } from '../hooks/useWorkoutStore';
import type { Routine } from '../types/models';
import { ExerciseModal } from './ExerciseModal';

interface RoutineEditorModalProps {
  routine: Routine | null;
  initialItems: RoutineExerciseInput[];
  onClose: () => void;
  onSave: (name: string, items: RoutineExerciseInput[]) => void;
}

const RoutineEditorModal: React.FC<RoutineEditorModalProps> = ({
  routine,
  initialItems,
  onClose,
  onSave,
}) => {
  useModalBackButton(true, onClose);
  const { db, addExercise } = useWorkoutStore();
  const [name, setName] = useState(routine?.name ?? '');
  const [items, setItems] = useState<RoutineExerciseInput[]>(initialItems);
  const [pickerQuery, setPickerQuery] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showNewExercise, setShowNewExercise] = useState(false);
  const [error, setError] = useState('');

  const exMap = useMemo(
    () => new Map(db.exercises.map((e) => [e.exercise_id, e])),
    [db.exercises]
  );

  const selectedIds = useMemo(() => new Set(items.map((i) => i.exercise_id)), [items]);

  const availableExercises = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return db.exercises
      .filter((e) => !e.archived && !selectedIds.has(e.exercise_id))
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.machine_id.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [db.exercises, pickerQuery, selectedIds]);

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Routine name is required.');
      return;
    }
    if (items.length === 0) {
      setError('Add at least one exercise to the routine.');
      return;
    }
    onSave(name.trim(), items);
    onClose();
  };

  return (
    <>
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-modal-title"
      >
        <form className="modal-panel" onSubmit={handleSubmit}>
          <div className="row-between">
            <h2 id="routine-modal-title" className="page-title" style={{ fontSize: '1.15rem' }}>
              {routine ? 'Edit Routine' : 'New Routine'}
            </h2>
            <button
              type="button"
              className="btn--icon"
              onClick={onClose}
              aria-label="Close routine modal"
            >
              <X size={18} />
            </button>
          </div>

          {error && <div className="alert-banner alert-banner--error">{error}</div>}

          <div className="field">
            <label className="field-label" htmlFor="routine-name-input">
              Routine Name *
            </label>
            <input
              id="routine-name-input"
              className="input"
              type="text"
              placeholder="e.g. Pull, Push 1, Push 2"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              autoFocus
              required
            />
          </div>

          <div>
            <p className="section-label">Preferred Exercise Order ({items.length})</p>
            {items.length === 0 ? (
              <p className="field-hint">
                Select exercises below to build your routine in the order you prefer to perform
                them.
              </p>
            ) : (
              <div className="stack-sm">
                {items.map((item, idx) => {
                  const ex = exMap.get(item.exercise_id);
                  if (!ex) return null;
                  return (
                    <div
                      key={item.exercise_id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(ev) => ev.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null) moveItem(dragIdx, idx);
                        setDragIdx(null);
                      }}
                      className="logged-set-row"
                      style={{
                        borderColor:
                          dragIdx === idx ? 'var(--accent-amber)' : 'var(--border-hairline)',
                      }}
                    >
                      <div className="row-wrap" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                        <GripVertical size={15} color="var(--text-muted)" />
                        <span className="order-index" style={{ width: 22, height: 22, fontSize: '0.72rem' }}>
                          {idx + 1}
                        </span>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: '0.9rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ex.name}
                        </span>
                      </div>

                      <div className="row-wrap" style={{ gap: 4, flexShrink: 0 }}>
                        <label
                          className="field-hint mono"
                          htmlFor={`target-sets-${ex.exercise_id}`}
                          style={{ marginRight: 2 }}
                        >
                          Sets
                        </label>
                        <input
                          id={`target-sets-${ex.exercise_id}`}
                          className="input mono"
                          type="number"
                          min={1}
                          max={20}
                          value={item.target_sets}
                          onChange={(e) => {
                            const val = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                            setItems((prev) =>
                              prev.map((it) =>
                                it.exercise_id === item.exercise_id
                                  ? { ...it, target_sets: val }
                                  : it
                              )
                            );
                          }}
                          style={{
                            width: 48,
                            minHeight: 34,
                            padding: '4px 6px',
                            textAlign: 'center',
                            fontSize: '0.86rem',
                          }}
                        />
                        <button
                          type="button"
                          className="btn--icon"
                          style={{ minWidth: 30, minHeight: 32 }}
                          disabled={idx === 0}
                          aria-label={`Move ${ex.name} up`}
                          onClick={() => moveItem(idx, idx - 1)}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn--icon"
                          style={{ minWidth: 30, minHeight: 32 }}
                          disabled={idx === items.length - 1}
                          aria-label={`Move ${ex.name} down`}
                          onClick={() => moveItem(idx, idx + 1)}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn--icon"
                          style={{ minWidth: 30, minHeight: 32, color: 'var(--text-failure)' }}
                          aria-label={`Remove ${ex.name}`}
                          onClick={() =>
                            setItems((prev) =>
                              prev.filter((it) => it.exercise_id !== item.exercise_id)
                            )
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <hr className="divider" />

          <div className="stack-sm">
            <div className="row-between">
              <p className="section-label" style={{ margin: 0 }}>
                Add Exercises from Library
              </p>
              <button
                type="button"
                id="routine-inline-new-ex-btn"
                className="btn btn--ghost btn--sm"
                style={{ color: 'var(--accent-amber)', whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => setShowNewExercise(true)}
              >
                <Plus size={14} />
                New Exercise
              </button>
            </div>

            {db.exercises.filter((e) => !e.archived).length > 4 && (
              <input
                className="input"
                type="search"
                placeholder="Filter exercises..."
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
              />
            )}

            {availableExercises.length === 0 ? (
              <p className="field-hint">
                {db.exercises.filter((e) => !e.archived).length === 0
                  ? 'Your exercise library is empty. Click "+ New Exercise" to create one now.'
                  : 'All matching exercises are already in this routine.'}
              </p>
            ) : (
              <div className="row-wrap" style={{ maxHeight: 160, overflowY: 'auto', paddingTop: 2 }}>
                {availableExercises.map((ex) => (
                  <button
                    key={ex.exercise_id}
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => {
                      setItems((prev) => [...prev, { exercise_id: ex.exercise_id, target_sets: 4 }]);
                      if (error) setError('');
                    }}
                  >
                    <Plus size={14} />
                    {ex.name}
                    {ex.machine_id ? ` (#${ex.machine_id})` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="row-between" style={{ marginTop: 6 }}>
            <button type="button" className="btn btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button id="save-routine-btn" type="submit" className="btn btn--primary" style={{ flex: 1 }}>
              {routine ? 'Save Routine' : 'Create Routine'}
            </button>
          </div>
        </form>
      </div>

      {showNewExercise && (
        <ExerciseModal
          onClose={() => setShowNewExercise(false)}
          onSave={(data) => {
            const created = addExercise(data);
            setItems((prev) => [...prev, { exercise_id: created.exercise_id, target_sets: 4 }]);
          }}
        />
      )}
    </>
  );
};

interface RoutinesViewProps {
  onOpenRoutineAnalytics: (routineId: number) => void;
  onOpenExerciseAnalytics: (exerciseId: number, routineId: number) => void;
}

export const RoutinesView: React.FC<RoutinesViewProps> = ({
  onOpenRoutineAnalytics,
  onOpenExerciseAnalytics,
}) => {
  const { db, addRoutine, updateRoutine, duplicateRoutine, toggleArchiveRoutine } =
    useWorkoutStore();
  const [showArchived, setShowArchived] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const exMap = useMemo(
    () => new Map(db.exercises.map((e) => [e.exercise_id, e])),
    [db.exercises]
  );

  const routines = useMemo(
    () =>
      [...db.routines]
        .filter((r) => (showArchived ? true : !r.archived))
        .sort((a, b) => Number(a.archived) - Number(b.archived) || a.routine_id - b.routine_id),
    [db.routines, showArchived]
  );

  const archivedCount = db.routines.filter((r) => r.archived).length;

  const getRoutineItems = (routineId: number): RoutineExerciseInput[] =>
    db.routineExercises
      .filter((re) => re.routine_id === routineId)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((re) => ({ exercise_id: re.exercise_id, target_sets: re.target_sets }));

  return (
    <section className="stack-md" aria-label="Routines">
      <div className="page-header">
        <div>
          <h1 className="page-title">Routines</h1>
          <p className="page-subtitle">Tap any routine chart or exercise to view routine-only progress</p>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {archivedCount > 0 && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? 'Hide archived' : `Archived (${archivedCount})`}
            </button>
          )}
          <button
            id="new-routine-btn"
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              setEditingRoutine(null);
              setModalOpen(true);
            }}
          >
            <Plus size={16} />
            New
          </button>
        </div>
      </div>

      {routines.length === 0 ? (
        <div className="empty-state">
          <ListChecks size={32} color="var(--text-muted)" />
          <h2 className="empty-state-title">No routines yet</h2>
          <p className="empty-state-desc">
            Create routines like Pull, Push 1, and Push 2 with your preferred exercise order and
            target sets.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setEditingRoutine(null);
              setModalOpen(true);
            }}
          >
            <Plus size={18} />
            Create Your First Routine
          </button>
        </div>
      ) : (
        <div className="stack-md">
          {routines.map((rt) => {
            const items = getRoutineItems(rt.routine_id);
            return (
              <article
                key={rt.routine_id}
                className="surface-card"
                style={{ opacity: rt.archived ? 0.6 : 1 }}
              >
                <div className="row-between">
                  <button
                    type="button"
                    className="card-drill-btn"
                    onClick={() => onOpenRoutineAnalytics(rt.routine_id)}
                  >
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <h2 style={{ margin: 0, fontSize: '1.06rem', fontWeight: 800 }}>{rt.name}</h2>
                      <span className="badge badge--neutral">{items.length} exercises</span>
                      {rt.archived && <span className="badge badge--skipped">Archived</span>}
                    </div>
                  </button>
                  <div className="row-wrap" style={{ gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={`View analytics for ${rt.name}`}
                      title={`View ${rt.name} progress`}
                      onClick={() => onOpenRoutineAnalytics(rt.routine_id)}
                    >
                      <TrendingUp size={15} color="var(--accent-amber)" />
                    </button>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={`Edit ${rt.name}`}
                      onClick={() => {
                        setEditingRoutine(rt);
                        setModalOpen(true);
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={`Duplicate ${rt.name}`}
                      onClick={() => duplicateRoutine(rt.routine_id)}
                    >
                      <Copy size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={rt.archived ? `Restore ${rt.name}` : `Archive ${rt.name}`}
                      onClick={() => toggleArchiveRoutine(rt.routine_id)}
                    >
                      {rt.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                    </button>
                  </div>
                </div>

                {items.length > 0 && (
                  <ol className="routine-ex-list">
                    {items.map((it, idx) => {
                      const ex = exMap.get(it.exercise_id);
                      const exName = ex?.name ?? `Exercise #${it.exercise_id}`;
                      return (
                        <li key={it.exercise_id}>
                          <button
                            type="button"
                            className="routine-ex-link"
                            aria-label={`View ${exName} progress in ${rt.name}`}
                            onClick={() => onOpenExerciseAnalytics(it.exercise_id, rt.routine_id)}
                          >
                            <span className="routine-ex-link-main">
                              <span className="mono text-muted" style={{ fontSize: '0.76rem', minWidth: 16 }}>
                                {idx + 1}.
                              </span>
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                {exName}
                              </span>
                              <span className="mono text-muted" style={{ fontSize: '0.78rem' }}>
                                ({it.target_sets} sets)
                              </span>
                            </span>
                            <ChevronRight size={14} color="var(--text-muted)" />
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <RoutineEditorModal
          routine={editingRoutine}
          initialItems={editingRoutine ? getRoutineItems(editingRoutine.routine_id) : []}
          onClose={() => setModalOpen(false)}
          onSave={(name, items) => {
            if (editingRoutine) {
              updateRoutine(editingRoutine.routine_id, name, items);
            } else {
              addRoutine(name, items);
            }
          }}
        />
      )}
    </section>
  );
};
