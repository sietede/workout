import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import {
  type AnalyticsRange,
  buildRoutineColorMap,
  type ExerciseAnalyticsMetric,
  getExerciseAnalyticsSummary,
  getExerciseHistory,
  getExerciseRoutineScopes,
  getPointMetricValue,
  type WeightDisplayMode,
} from '../domain/analyticsLogic';
import { formatCompactDuration, formatShortDate } from '../domain/workoutLogic';
import { useWorkoutStore } from '../hooks/useWorkoutStore';
import { WEIGHT_MODE_LABELS } from '../types/models';
import { ProgressChart } from './ProgressChart';

interface ExerciseAnalyticsViewProps {
  exerciseId: number;
  initialRoutineId: number | null;
  onBack: () => void;
}

const RANGE_OPTIONS: AnalyticsRange[] = ['1M', '3M', '6M', '1Y', 'ALL'];

function formatSigned(val: number, unit: string): string {
  const rounded = Math.round(val * 100) / 100;
  if (rounded === 0) return `0 ${unit}`;
  return `${rounded > 0 ? '+' : ''}${rounded} ${unit}`;
}

export const ExerciseAnalyticsView: React.FC<ExerciseAnalyticsViewProps> = ({
  exerciseId,
  initialRoutineId,
  onBack,
}) => {
  const { db } = useWorkoutStore();
  const exercise = db.exercises.find((e) => e.exercise_id === exerciseId);

  const isBodyweight = exercise?.weight_mode === 'bodyweight';
  const hasMultiplier =
    exercise?.weight_mode === 'half_bar' || exercise?.weight_mode === 'per_hand';

  const [routineScope, setRoutineScope] = useState<number | null>(initialRoutineId);
  const [range, setRange] = useState<AnalyticsRange>('ALL');
  const [metric, setMetric] = useState<ExerciseAnalyticsMetric>(() =>
    isBodyweight ? 'maxReps' : 'weight'
  );
  const [weightDisplay, setWeightDisplay] = useState<WeightDisplayMode>('entered');
  const [hideInjury, setHideInjury] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [expandedSessions, setExpandedSessions] = useState<Record<number, boolean>>({});

  const routineScopes = useMemo(
    () => getExerciseRoutineScopes(db, exerciseId),
    [db, exerciseId]
  );

  const activeMetric: ExerciseAnalyticsMetric = useMemo(() => {
    if (isBodyweight) {
      return metric === 'totalReps' ? 'totalReps' : 'maxReps';
    }
    return metric === 'maxReps' ? 'weight' : metric;
  }, [isBodyweight, metric]);

  const points = useMemo(
    () =>
      getExerciseHistory(db, exerciseId, {
        routineId: routineScope,
        range,
        includeSkipped: true,
      }),
    [db, exerciseId, range, routineScope]
  );

  const summary = useMemo(() => {
    if (!exercise) return null;
    return getExerciseAnalyticsSummary(points, exercise, { excludeInjury: true });
  }, [exercise, points]);

  const chartItems = useMemo(() => {
    return points
      .filter((p) => !p.skipped && (!hideInjury || !p.hadInjury))
      .map((point) => ({
        point,
        value: getPointMetricValue(point, activeMetric, weightDisplay, Boolean(isBodyweight)),
      }))
      .filter((item): item is { point: typeof item.point; value: number } => item.value !== null);
  }, [activeMetric, hideInjury, isBodyweight, points, weightDisplay]);

  const distinctRoutineIdsInChart = useMemo(
    () => Array.from(new Set(chartItems.map((i) => i.point.routineId))),
    [chartItems]
  );

  const colorByRoutine = routineScope === null && distinctRoutineIdsInChart.length > 1;
  const routineColorMap = useMemo(
    () => buildRoutineColorMap(distinctRoutineIdsInChart),
    [distinctRoutineIdsInChart]
  );

  const activeChartItem = useMemo(() => {
    if (chartItems.length === 0) return null;
    return (
      chartItems.find((i) => i.point.sessionId === selectedSessionId) ??
      chartItems[chartItems.length - 1]
    );
  }, [chartItems, selectedSessionId]);

  if (!exercise || !summary) {
    return (
      <div className="empty-state">
        <p className="empty-state-desc">Exercise not found.</p>
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          Go Back
        </button>
      </div>
    );
  }

  const unit = exercise.unit;
  const activeRoutineName =
    routineScope === null
      ? 'All Routines'
      : (routineScopes.find((r) => r.routineId === routineScope)?.name ??
        db.routines.find((r) => r.routine_id === routineScope)?.name ??
        `Routine #${routineScope}`);

  const metricTabs: Array<{ id: ExerciseAnalyticsMetric; label: string }> = isBodyweight
    ? [
        { id: 'maxReps', label: 'Max Reps' },
        { id: 'totalReps', label: 'Total Reps' },
      ]
    : [
        { id: 'weight', label: 'Top Weight' },
        { id: 'e1rm', label: 'Est. 1RM' },
        { id: 'volume', label: 'Volume' },
        { id: 'totalReps', label: 'Total Reps' },
      ];

  const unitSuffix =
    activeMetric === 'maxReps' || activeMetric === 'totalReps' ? ' reps' : ` ${unit}`;

  const formatWeightVal = (entered: number | null, total: number | null): number => {
    if (weightDisplay === 'total') return total ?? entered ?? 0;
    return entered ?? 0;
  };

  // KPI calculations
  const prPrimary = isBodyweight
    ? summary.bestMaxRepsPoint
      ? `${summary.bestMaxRepsPoint.maxReps} reps`
      : '—'
    : summary.bestWeightPoint
      ? `${formatWeightVal(
          summary.bestWeightPoint.maxWeightEntered,
          summary.bestWeightPoint.maxWeightTotal
        )}×${summary.bestWeightPoint.repsAtMaxWeight}`
      : '—';

  const prSub = isBodyweight
    ? summary.bestMaxRepsPoint
      ? formatShortDate(summary.bestMaxRepsPoint.workoutDate)
      : 'No logs'
    : summary.bestWeightPoint
      ? formatShortDate(summary.bestWeightPoint.workoutDate)
      : 'No logs';

  let progressPrimary = '—';
  let progressSub = 'Need 2+ sessions';
  let progressTone: 'up' | 'down' | 'flat' = 'flat';

  if (summary.firstComparedPoint && summary.latestComparedPoint) {
    if (isBodyweight && summary.repsDelta !== null) {
      progressPrimary = formatSigned(summary.repsDelta, 'reps');
      progressSub = `since ${formatShortDate(summary.firstComparedPoint.workoutDate)}`;
      progressTone = summary.repsDelta > 0 ? 'up' : summary.repsDelta < 0 ? 'down' : 'flat';
    } else if (!isBodyweight && summary.weightDeltaEntered !== null) {
      const delta =
        weightDisplay === 'total'
          ? (summary.weightDeltaTotal ?? summary.weightDeltaEntered)
          : summary.weightDeltaEntered;
      progressPrimary = formatSigned(delta, unit);
      progressSub =
        summary.weightDeltaPct !== null
          ? `${summary.weightDeltaPct >= 0 ? '+' : ''}${summary.weightDeltaPct}% · ${formatShortDate(
              summary.firstComparedPoint.workoutDate
            )}`
          : `since ${formatShortDate(summary.firstComparedPoint.workoutDate)}`;
      progressTone = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
    }
  }

  const thirdKpiLabel = isBodyweight ? 'Best Total' : 'Best e1RM';
  const thirdKpiValue = isBodyweight
    ? summary.bestTotalRepsPoint
      ? `${summary.bestTotalRepsPoint.totalReps} r`
      : '—'
    : summary.bestE1rmPoint
      ? `${
          weightDisplay === 'total'
            ? (summary.bestE1rmPoint.bestE1rmTotal ?? summary.bestE1rmPoint.bestE1rmEntered)
            : summary.bestE1rmPoint.bestE1rmEntered
        }`
      : '—';

  const latestNonInjuryOrAny = summary.latestComparedPoint ?? summary.latestPerformedPoint;
  const newestFirstPoints = [...points].reverse();

  const toggleExpand = (sessionId: number) => {
    setExpandedSessions((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  return (
    <section className="stack-md" aria-label={`${exercise.name} Analytics`}>
      {/* Routine Scope Filter Bar */}
      {routineScopes.length > 0 && (
        <div className="analytics-pill-bar" role="group" aria-label="Filter by routine">
          {routineScopes.map((rt) => {
            const active = routineScope === rt.routineId;
            return (
              <button
                key={rt.routineId}
                type="button"
                className={`analytics-scope-pill ${active ? 'analytics-scope-pill--active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  setRoutineScope(rt.routineId);
                  setSelectedSessionId(null);
                }}
              >
                {rt.name} only
                {rt.sessionCount > 0 && (
                  <span className="analytics-pill-count">{rt.sessionCount}</span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            className={`analytics-scope-pill ${routineScope === null ? 'analytics-scope-pill--active' : ''}`}
            aria-pressed={routineScope === null}
            onClick={() => {
              setRoutineScope(null);
              setSelectedSessionId(null);
            }}
          >
            All Routines
          </button>
        </div>
      )}

      {/* Time Range & Weight Display Controls */}
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="analytics-segmented" role="group" aria-label="Time range">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`analytics-seg-btn ${range === r ? 'analytics-seg-btn--active' : ''}`}
              aria-pressed={range === r}
              onClick={() => {
                setRange(r);
                setSelectedSessionId(null);
              }}
            >
              {r === 'ALL' ? 'All' : r}
            </button>
          ))}
        </div>

        {hasMultiplier && (
          <div className="analytics-segmented" role="group" aria-label="Weight display mode">
            <button
              type="button"
              className={`analytics-seg-btn ${
                weightDisplay === 'entered' ? 'analytics-seg-btn--active' : ''
              }`}
              aria-pressed={weightDisplay === 'entered'}
              onClick={() => setWeightDisplay('entered')}
            >
              {WEIGHT_MODE_LABELS[exercise.weight_mode].badge}
            </button>
            <button
              type="button"
              className={`analytics-seg-btn ${
                weightDisplay === 'total' ? 'analytics-seg-btn--active' : ''
              }`}
              aria-pressed={weightDisplay === 'total'}
              onClick={() => setWeightDisplay('total')}
            >
              Total 2×
            </button>
          </div>
        )}
      </div>

      {/* Empty state if zero history in this scope & range */}
      {points.length === 0 ? (
        <div className="empty-state">
          <TrendingUp size={30} color="var(--text-muted)" />
          <h2 className="empty-state-title">No history in this view</h2>
          <p className="empty-state-desc">
            {routineScope !== null
              ? `No sets logged for ${exercise.name} in ${activeRoutineName}${
                  range !== 'ALL' ? ` over the last ${range}` : ''
                }.`
              : `Log your first set of ${exercise.name} to start tracking weight, reps, and progression trends.`}
          </p>
          {(routineScope !== null || range !== 'ALL') && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setRoutineScope(null);
                setRange('ALL');
              }}
            >
              Show All History
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 3-Column KPI Strip */}
          <div className="grid-3">
            <div className="analytics-kpi-card">
              <span className="analytics-kpi-label">Best Set</span>
              <span className="analytics-kpi-val mono">{prPrimary}</span>
              <span className="analytics-kpi-sub">{prSub}</span>
            </div>
            <div className="analytics-kpi-card">
              <span className="analytics-kpi-label">Progress</span>
              <span
                className={`analytics-kpi-val mono ${
                  progressTone === 'up'
                    ? 'analytics-val--up'
                    : progressTone === 'down'
                      ? 'analytics-val--down'
                      : ''
                }`}
              >
                {progressPrimary}
              </span>
              <span className="analytics-kpi-sub">{progressSub}</span>
            </div>
            <div className="analytics-kpi-card">
              <span className="analytics-kpi-label">{thirdKpiLabel}</span>
              <span className="analytics-kpi-val mono">{thirdKpiValue}</span>
              <span className="analytics-kpi-sub">
                {summary.performedCount} {summary.performedCount === 1 ? 'session' : 'sessions'}
              </span>
            </div>
          </div>

          {/* Actionable Effort Signal Callout */}
          {summary.latestEffortHint && latestNonInjuryOrAny && (
            <div className="analytics-insight-strip">
              {summary.latestEffortHint === 'more' ? (
                <>
                  <span className="badge badge--more">↑ Easy</span>
                  <span>
                    Last {latestNonInjuryOrAny.routineName} session (
                    {formatShortDate(latestNonInjuryOrAny.workoutDate)}) felt easy at{' '}
                    <strong className="mono">
                      {isBodyweight
                        ? `${latestNonInjuryOrAny.maxReps} reps`
                        : `${formatWeightVal(
                            latestNonInjuryOrAny.maxWeightEntered,
                            latestNonInjuryOrAny.maxWeightTotal
                          )} ${unit} × ${latestNonInjuryOrAny.repsAtMaxWeight}`}
                    </strong>
                    .
                  </span>
                </>
              ) : (
                <>
                  <span className="badge badge--failure">🥵 Failure</span>
                  <span>
                    Last {latestNonInjuryOrAny.routineName} session (
                    {formatShortDate(latestNonInjuryOrAny.workoutDate)}) reached failure at{' '}
                    <strong className="mono">
                      {isBodyweight
                        ? `${latestNonInjuryOrAny.maxReps} reps`
                        : `${formatWeightVal(
                            latestNonInjuryOrAny.maxWeightEntered,
                            latestNonInjuryOrAny.maxWeightTotal
                          )} ${unit} × ${latestNonInjuryOrAny.repsAtMaxWeight}`}
                    </strong>
                    .
                  </span>
                </>
              )}
            </div>
          )}

          {/* Chart Card */}
          <div className="surface-card stack-sm">
            <div className="row-between" style={{ gap: 8 }}>
              <div className="analytics-metric-tabs" role="tablist" aria-label="Chart metric">
                {metricTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeMetric === t.id}
                    className={`analytics-metric-tab ${
                      activeMetric === t.id ? 'analytics-metric-tab--active' : ''
                    }`}
                    onClick={() => setMetric(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {chartItems.length > 1 && (
                <span className="field-hint" style={{ whiteSpace: 'nowrap' }}>
                  Tap dot
                </span>
              )}
            </div>

            {/* Active Point Readout Callout */}
            {activeChartItem && (
              <div className="analytics-callout">
                <div style={{ minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <strong style={{ fontSize: '0.84rem' }}>
                      {formatShortDate(activeChartItem.point.workoutDate)}
                    </strong>
                    <span className="badge badge--neutral">
                      {activeChartItem.point.routineName}
                    </span>
                    {activeChartItem.point.effortHint === 'more' && (
                      <span className="badge badge--more">↑ Easy</span>
                    )}
                    {activeChartItem.point.effortHint === 'failure' && (
                      <span className="badge badge--failure">🥵 Failure</span>
                    )}
                    {activeChartItem.point.hadInjury && (
                      <span className="badge badge--injury">🩹 Injury</span>
                    )}
                  </div>
                  <div className="mono text-secondary" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                    {isBodyweight
                      ? `Max ${activeChartItem.point.maxReps} reps · ${activeChartItem.point.totalReps} total`
                      : `${formatWeightVal(
                          activeChartItem.point.maxWeightEntered,
                          activeChartItem.point.maxWeightTotal
                        )} ${unit} × ${activeChartItem.point.repsAtMaxWeight}${
                          hasMultiplier && weightDisplay === 'entered' && activeChartItem.point.maxWeightTotal !== null
                            ? ` (Total ${activeChartItem.point.maxWeightTotal} ${unit})`
                            : ''
                        }`}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className="mono" style={{ fontSize: '0.96rem', fontWeight: 800 }}>
                    {activeMetric === 'volume'
                      ? `${activeChartItem.value.toLocaleString()} ${unit}`
                      : `${activeChartItem.value}${unitSuffix}`}
                  </div>
                  <div className="field-hint">
                    {activeChartItem.point.sets.length}{' '}
                    {activeChartItem.point.sets.length === 1 ? 'set' : 'sets'}
                  </div>
                </div>
              </div>
            )}

            <ProgressChart
              items={chartItems}
              selectedSessionId={activeChartItem?.point.sessionId ?? null}
              onSelectSession={(sessId) => {
                setSelectedSessionId(sessId);
                setExpandedSessions((prev) => ({ ...prev, [sessId]: true }));
              }}
              colorByRoutine={colorByRoutine}
              routineColorMap={routineColorMap}
              unitSuffix={unitSuffix}
            />

            {/* Chart Legend & Injury Dip Toggle */}
            <div className="analytics-chart-footer">
              <div className="row-wrap" style={{ gap: 10 }}>
                {colorByRoutine ? (
                  distinctRoutineIdsInChart.map((rId) => {
                    const name =
                      db.routines.find((r) => r.routine_id === rId)?.name ?? `Routine #${rId}`;
                    return (
                      <span key={rId} className="analytics-legend-item">
                        <span
                          className="analytics-legend-dot"
                          style={{ background: routineColorMap.get(rId) }}
                        />
                        {name}
                      </span>
                    );
                  })
                ) : (
                  <>
                    <span className="analytics-legend-item">
                      <span
                        className="analytics-legend-dot analytics-legend-dot--ring"
                        style={{ borderColor: 'var(--accent-green)' }}
                      />
                      Easy
                    </span>
                    <span className="analytics-legend-item">
                      <span
                        className="analytics-legend-dot analytics-legend-dot--ring"
                        style={{ borderColor: 'var(--accent-red)' }}
                      />
                      Failure
                    </span>
                  </>
                )}
                {summary.hasInjurySessions && (
                  <span className="analytics-legend-item">
                    <span
                      className="analytics-legend-dot analytics-legend-dot--ring"
                      style={{
                        borderColor: 'var(--accent-amber)',
                        background: 'var(--bg-surface)',
                      }}
                    />
                    Injury
                  </span>
                )}
              </div>

              {summary.hasInjurySessions && (
                <label className="analytics-checkbox-label">
                  <input
                    type="checkbox"
                    checked={hideInjury}
                    onChange={(e) => {
                      setHideInjury(e.target.checked);
                      setSelectedSessionId(null);
                    }}
                  />
                  <span>Hide injury dips</span>
                </label>
              )}
            </div>
          </div>

          {/* Expandable Session History List */}
          <div className="stack-sm">
            <div className="row-between">
              <h2 className="section-label" style={{ margin: 0 }}>
                Session History ({points.length})
              </h2>
              <span className="field-hint">Newest first</span>
            </div>

            {newestFirstPoints.map((p, idx) => {
              if (p.skipped) {
                return (
                  <div
                    key={`skip-${p.sessionId}`}
                    className="analytics-history-row analytics-history-row--skipped"
                  >
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong className="mono" style={{ fontSize: '0.84rem' }}>
                        {formatShortDate(p.workoutDate)}
                      </strong>
                      {routineScope === null && (
                        <span className="badge badge--neutral">{p.routineName}</span>
                      )}
                      <span className="badge badge--injury">
                        Skipped{p.skipNote ? ` · ${p.skipNote}` : ''}
                      </span>
                    </div>
                    <span className="field-hint">0 sets</span>
                  </div>
                );
              }

              const isExpanded = expandedSessions[p.sessionId] ?? idx === 0;
              const isSelected = activeChartItem?.point.sessionId === p.sessionId;
              const topWeightVal = formatWeightVal(p.maxWeightEntered, p.maxWeightTotal);
              const e1rmVal =
                weightDisplay === 'total'
                  ? (p.bestE1rmTotal ?? p.bestE1rmEntered)
                  : p.bestE1rmEntered;
              const volVal = weightDisplay === 'total' ? p.volumeTotal : p.volumeEntered;

              return (
                <div
                  key={p.sessionId}
                  className={`analytics-history-card ${
                    isSelected ? 'analytics-history-card--selected' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="analytics-history-trigger"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      toggleExpand(p.sessionId);
                      setSelectedSessionId(p.sessionId);
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                      <strong className="mono" style={{ fontSize: '0.84rem' }}>
                        {formatShortDate(p.workoutDate)}
                      </strong>
                      {routineScope === null && (
                        <span className="badge badge--neutral">{p.routineName}</span>
                      )}
                      <span className="mono" style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                        {isBodyweight
                          ? `Max ${p.maxReps} reps`
                          : `${topWeightVal} ${unit} × ${p.repsAtMaxWeight}`}
                      </span>
                      <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                        · {p.sets.length} {p.sets.length === 1 ? 'set' : 'sets'}
                      </span>
                      {p.effortHint === 'more' && (
                        <span className="badge badge--more">↑ Easy</span>
                      )}
                      {p.effortHint === 'failure' && (
                        <span className="badge badge--failure">🥵</span>
                      )}
                      {p.hadInjury && <span className="badge badge--injury">🩹</span>}
                    </div>
                    {isExpanded ? (
                      <ChevronUp size={15} color="var(--text-muted)" />
                    ) : (
                      <ChevronDown size={15} color="var(--text-muted)" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="analytics-history-body">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        {p.sets.map((s) => {
                          const setWeight = formatWeightVal(s.weight_entered, s.weight_total);
                          return (
                            <span key={s.set_id} className="last-set-chip">
                              <span className="text-muted">#{s.set_number}</span>
                              {isBodyweight ? `${s.reps} reps` : `${setWeight}×${s.reps}`}
                              {s.could_do_more && (
                                <span style={{ color: 'var(--accent-green)' }}>↑</span>
                              )}
                              {s.to_failure && <span>🥵</span>}
                              {s.injury && <span>🩹</span>}
                            </span>
                          );
                        })}
                      </div>

                      <div className="analytics-history-meta">
                        {isBodyweight ? (
                          <span>
                            Total: <strong className="mono">{p.totalReps} reps</strong>
                          </span>
                        ) : (
                          <>
                            <span>
                              Vol: <strong className="mono">{volVal.toLocaleString()} {unit}</strong>
                            </span>
                            {e1rmVal !== null && (
                              <span>
                                e1RM: <strong className="mono">{e1rmVal} {unit}</strong>
                              </span>
                            )}
                          </>
                        )}
                        {p.avgRestSec !== null && (
                          <span>
                            Avg rest:{' '}
                            <strong className="mono">
                              {formatCompactDuration(p.avgRestSec)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
