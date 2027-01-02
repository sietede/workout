import React, { useMemo, useState } from 'react';
import { ChevronRight, TrendingUp } from 'lucide-react';
import {
  type AnalyticsRange,
  getRoutineAnalyticsOverview,
} from '../domain/analyticsLogic';
import { formatShortDate } from '../domain/workoutLogic';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { Sparkline } from './ProgressChart';

interface RoutineAnalyticsViewProps {
  routineId: number;
  onSelectExercise: (exerciseId: number) => void;
  onBack: () => void;
}

const RANGE_OPTIONS: AnalyticsRange[] = ['1M', '3M', '6M', '1Y', 'ALL'];

export const RoutineAnalyticsView: React.FC<RoutineAnalyticsViewProps> = ({
  routineId,
  onSelectExercise,
  onBack,
}) => {
  const { db } = useWorkoutStore();
  const [range, setRange] = useState<AnalyticsRange>('ALL');

  const overview = useMemo(
    () => getRoutineAnalyticsOverview(db, routineId, { range }),
    [db, range, routineId]
  );

  if (!overview) {
    return (
      <div className="empty-state">
        <p className="empty-state-desc">Routine not found.</p>
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          Go Back
        </button>
      </div>
    );
  }

  return (
    <section className="stack-md" aria-label={`${overview.routine.name} Analytics`}>
      {/* Time Range Selector */}
      <div className="row-between" style={{ gap: 8 }}>
        <div className="analytics-segmented" role="group" aria-label="Time range">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`analytics-seg-btn ${range === r ? 'analytics-seg-btn--active' : ''}`}
              aria-pressed={range === r}
              onClick={() => setRange(r)}
            >
              {r === 'ALL' ? 'All' : r}
            </button>
          ))}
        </div>
        <span className="field-hint">Routine-only history</span>
      </div>

      {/* Routine Summary KPI Strip */}
      <div className="grid-3">
        <div className="analytics-kpi-card">
          <span className="analytics-kpi-label">Sessions</span>
          <span className="analytics-kpi-val mono">{overview.sessionCount}</span>
          <span className="analytics-kpi-sub">
            {overview.lastSessionDate ? `Last ${formatShortDate(overview.lastSessionDate)}` : 'None yet'}
          </span>
        </div>
        <div className="analytics-kpi-card">
          <span className="analytics-kpi-label">Cadence</span>
          <span className="analytics-kpi-val mono">
            {overview.sessionsPerWeek !== null ? `${overview.sessionsPerWeek}/wk` : '—'}
          </span>
          <span className="analytics-kpi-sub">
            {overview.avgDaysBetweenSessions !== null
              ? `Avg ${overview.avgDaysBetweenSessions}d gap`
              : 'Need 2+'}
          </span>
        </div>
        <div className="analytics-kpi-card">
          <span className="analytics-kpi-label">Trending Up</span>
          <span
            className={`analytics-kpi-val mono ${
              overview.trendingUpCount > 0 ? 'analytics-val--up' : ''
            }`}
          >
            {overview.comparedExerciseCount > 0
              ? `${overview.trendingUpCount}/${overview.comparedExerciseCount}`
              : '—'}
          </span>
          <span className="analytics-kpi-sub">exercises</span>
        </div>
      </div>

      {/* Routine Exercises Progress List */}
      {overview.rows.length === 0 ? (
        <div className="empty-state">
          <TrendingUp size={30} color="var(--text-muted)" />
          <h2 className="empty-state-title">No exercises in this routine</h2>
          <p className="empty-state-desc">
            Add exercises to {overview.routine.name} to track routine-specific progression here.
          </p>
        </div>
      ) : (
        <div className="stack-sm">
          <div className="row-between">
            <h2 className="section-label" style={{ margin: 0 }}>
              Exercises in {overview.routine.name} ({overview.rows.length})
            </h2>
            <span className="field-hint">Tap for chart</span>
          </div>

          {overview.rows.map((row, idx) => {
            const { exercise, latestPoint, latestSkip } = row;
            const isBodyweight = exercise.weight_mode === 'bodyweight';

            return (
              <button
                key={exercise.exercise_id}
                type="button"
                className="analytics-routine-row"
                onClick={() => onSelectExercise(exercise.exercise_id)}
              >
                <span className="order-index">{idx + 1}</span>

                <div className="checklist-main">
                  <div className="checklist-name-row">
                    <span className="checklist-name">{exercise.name}</span>
                    {exercise.machine_id && (
                      <span className="badge badge--machine">#{exercise.machine_id}</span>
                    )}
                  </div>

                  <div className="checklist-sub">
                    {latestPoint ? (
                      <>
                        <span className="mono" style={{ color: 'var(--text-primary)', fontWeight: 700 }}>
                          {isBodyweight
                            ? `Max ${latestPoint.maxReps} reps`
                            : `${latestPoint.maxWeightEntered ?? 0} ${exercise.unit} × ${
                                latestPoint.repsAtMaxWeight
                              }`}
                        </span>
                        {row.deltaLabel && (
                          <span
                            className={`mono analytics-delta-pill ${
                              row.deltaDirection === 'up'
                                ? 'analytics-delta-pill--up'
                                : row.deltaDirection === 'down'
                                  ? 'analytics-delta-pill--down'
                                  : ''
                            }`}
                          >
                            {row.deltaLabel}
                          </span>
                        )}
                        {latestPoint.effortHint === 'more' && (
                          <span className="badge badge--more">↑ Easy</span>
                        )}
                        {latestPoint.effortHint === 'failure' && (
                          <span className="badge badge--failure">🥵</span>
                        )}
                        {latestPoint.hadInjury && (
                          <span className="badge badge--injury">🩹</span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">No sets logged in {overview.routine.name}</span>
                    )}
                    {latestSkip && (
                      <span className="badge badge--injury">
                        Skipped {formatShortDate(latestSkip.workoutDate)}
                        {latestSkip.note ? ` · ${latestSkip.note}` : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="checklist-right">
                  <Sparkline values={row.sparklineValues} direction={row.deltaDirection} />
                  <ChevronRight size={16} color="var(--text-muted)" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
