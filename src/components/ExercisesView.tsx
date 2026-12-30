import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Dumbbell, Pencil, Plus, Search } from 'lucide-react';
import { getExerciseConfiguredSettings } from '../domain/workoutLogic';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { type Exercise, WEIGHT_MODE_LABELS } from '../types/models';
import { ExerciseModal } from './ExerciseModal';

export const ExercisesView: React.FC = () => {
  const { db, addExercise, updateExercise, toggleArchiveExercise } = useWorkoutStore();
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.exercises]
      .filter((e) => (showArchived ? true : !e.archived))
      .filter((e) => {
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.machine_id.toLowerCase().includes(q) ||
          e.cue.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
  }, [db.exercises, query, showArchived]);

  const archivedCount = db.exercises.filter((e) => e.archived).length;

  return (
    <section className="stack-md" aria-label="Exercise Library">
      <div className="page-header">
        <div>
          <h1 className="page-title">Exercises</h1>
          <p className="page-subtitle">
            {(() => {
              const count = db.exercises.filter((e) => !e.archived).length;
              return `${count} active ${count === 1 ? 'exercise' : 'exercises'} & machine settings`;
            })()}
          </p>
        </div>
        <button
          id="new-exercise-btn"
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
        >
          <Plus size={16} />
          New
        </button>
      </div>

      {db.exercises.length > 0 && (
        <div className="row-between">
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              id="exercise-search-input"
              className="input"
              style={{ paddingLeft: 36 }}
              type="search"
              placeholder="Search exercise or machine #..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {archivedCount > 0 && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? 'Hide archived' : `Archived (${archivedCount})`}
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty-state">
          <Dumbbell size={32} color="var(--text-muted)" />
          <h2 className="empty-state-title">
            {db.exercises.length === 0 ? 'No exercises yet' : 'No matching exercises'}
          </h2>
          <p className="empty-state-desc">
            Add your gym machines, barbell lifts, and bodyweight movements with their exact setup
            pins and cues.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus size={18} />
            Create Your First Exercise
          </button>
        </div>
      ) : (
        <div className="stack-sm">
          {filtered.map((ex) => {
            const configured = getExerciseConfiguredSettings(ex);
            return (
              <article
                key={ex.exercise_id}
                className="surface-card surface-card--compact"
                style={{ opacity: ex.archived ? 0.6 : 1 }}
              >
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong style={{ fontSize: '0.98rem' }}>{ex.name}</strong>
                      {ex.machine_id && <span className="badge badge--machine">#{ex.machine_id}</span>}
                      {ex.weight_mode !== 'total' && (
                        <span className="badge badge--neutral">
                          {WEIGHT_MODE_LABELS[ex.weight_mode].badge}
                        </span>
                      )}
                      {ex.archived && <span className="badge badge--skipped">Archived</span>}
                    </div>

                    {(configured.length > 0 || ex.cue) && (
                      <div className="row-wrap" style={{ marginTop: 8, gap: 6 }}>
                        {configured.map((s) => (
                          <span key={s.key} className="badge badge--neutral badge--mono">
                            {s.label}: {s.value}
                          </span>
                        ))}
                        {ex.cue && <span className="badge badge--neutral">Cue: {ex.cue}</span>}
                      </div>
                    )}
                  </div>

                  <div className="row-wrap" style={{ gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={`Edit ${ex.name}`}
                      onClick={() => {
                        setEditing(ex);
                        setModalOpen(true);
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label={ex.archived ? `Restore ${ex.name}` : `Archive ${ex.name}`}
                      onClick={() => toggleArchiveExercise(ex.exercise_id)}
                    >
                      {ex.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <ExerciseModal
          initial={editing}
          onClose={() => setModalOpen(false)}
          onSave={(data, existingId) => {
            if (existingId && editing) {
              updateExercise({ ...editing, ...data });
            } else {
              addExercise(data);
            }
          }}
        />
      )}
    </section>
  );
};
