import React, { useId } from 'react';
import type { ExerciseSessionPoint } from '../domain/analyticsLogic';
import { formatShortDate } from '../domain/workoutLogic';

export interface ProgressChartItem {
  point: ExerciseSessionPoint;
  value: number;
}

interface ProgressChartProps {
  items: ProgressChartItem[];
  selectedSessionId: number | null;
  onSelectSession: (sessionId: number) => void;
  colorByRoutine: boolean;
  routineColorMap: Map<number, string>;
  unitSuffix: string;
}

function formatAxisTick(value: number): string {
  if (Math.abs(value) >= 10_000) return `${(value / 1000).toFixed(0)}k`;
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`;
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export const ProgressChart: React.FC<ProgressChartProps> = ({
  items,
  selectedSessionId,
  onSelectSession,
  colorByRoutine,
  routineColorMap,
  unitSuffix,
}) => {
  const gradientId = useId();

  if (items.length === 0) {
    return (
      <div className="analytics-chart-empty">
        No logged sets match this filter yet.
      </div>
    );
  }

  const values = items.map((i) => i.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = rawMax - rawMin;
  const pad = span === 0 ? Math.max(2, Math.abs(rawMax) * 0.12) : span * 0.16;
  const yMin = Math.max(0, Math.floor((rawMin - pad) * 2) / 2);
  const yMax = Math.ceil((rawMax + pad) * 2) / 2;
  const yRange = yMax - yMin || 1;

  const width = 440;
  const height = 192;
  const left = 46;
  const right = 14;
  const top = 16;
  const bottom = 28;
  const innerW = width - left - right;
  const innerH = height - top - bottom;

  const coords = items.map((item, idx) => {
    const x =
      items.length === 1
        ? left + innerW / 2
        : left + (idx / (items.length - 1)) * innerW;
    const y = top + innerH - ((item.value - yMin) / yRange) * innerH;
    return { ...item, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length >= 2
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(top + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(top + innerH).toFixed(1)} Z`
      : '';

  const yTicks = [yMin, yMin + yRange / 2, yMax];

  const xLabelIndices = new Set<number>([0, coords.length - 1]);
  if (coords.length >= 5) {
    xLabelIndices.add(Math.floor(coords.length / 2));
  }

  const activeCoord =
    coords.find((c) => c.point.sessionId === selectedSessionId) ??
    coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="analytics-chart-svg"
      role="img"
      aria-label={`Progress chart across ${items.length} sessions`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-amber)" stopOpacity="0.24" />
          <stop offset="100%" stopColor="var(--accent-amber)" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {/* Horizontal gridlines & Y ticks */}
      {yTicks.map((tick, idx) => {
        const y = top + innerH - ((tick - yMin) / yRange) * innerH;
        return (
          <g key={idx}>
            <line
              x1={left}
              y1={y}
              x2={width - right}
              y2={y}
              stroke="var(--border-hairline)"
              strokeDasharray="3 3"
            />
            <text
              x={left - 8}
              y={y + 4}
              textAnchor="end"
              className="analytics-chart-axis"
            >
              {formatAxisTick(tick)}
            </text>
          </g>
        );
      })}

      {/* Vertical guide for active selection */}
      {activeCoord && (
        <line
          x1={activeCoord.x}
          y1={top}
          x2={activeCoord.x}
          y2={top + innerH}
          stroke="var(--border-strong)"
          strokeDasharray="2 3"
        />
      )}

      {/* Area + Trendline */}
      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
      {coords.length >= 2 && (
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent-amber)"
          strokeWidth={2.4}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* X axis date labels */}
      {coords.map((c, idx) => {
        if (!xLabelIndices.has(idx)) return null;
        const anchor =
          coords.length === 1
            ? 'middle'
            : idx === 0
              ? 'start'
              : idx === coords.length - 1
                ? 'end'
                : 'middle';
        return (
          <text
            key={`x-${c.point.sessionId}`}
            x={c.x}
            y={height - 6}
            textAnchor={anchor}
            className="analytics-chart-axis"
          >
            {formatShortDate(c.point.workoutDate)}
          </text>
        );
      })}

      {/* Interactive data points */}
      {coords.map((c) => {
        const isSelected = activeCoord?.point.sessionId === c.point.sessionId;
        const baseColor = colorByRoutine
          ? (routineColorMap.get(c.point.routineId) ?? 'var(--accent-amber)')
          : 'var(--accent-amber)';

        let fill = baseColor;
        let stroke = 'var(--bg-surface)';
        let strokeWidth = isSelected ? 2.5 : 1.75;

        if (c.point.hadInjury) {
          fill = 'var(--bg-surface)';
          stroke = 'var(--accent-amber)';
          strokeWidth = 2.5;
        } else if (!colorByRoutine && c.point.effortHint === 'more') {
          stroke = 'var(--accent-green)';
          strokeWidth = 2.4;
        } else if (!colorByRoutine && c.point.effortHint === 'failure') {
          stroke = 'var(--accent-red)';
          strokeWidth = 2.4;
        }

        const radius = isSelected ? 6.2 : 4.4;

        return (
          <g
            key={c.point.sessionId}
            className="analytics-chart-dot-group"
            tabIndex={0}
            role="button"
            aria-label={`${formatShortDate(c.point.workoutDate)}: ${c.value}${unitSuffix}`}
            onClick={() => onSelectSession(c.point.sessionId)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectSession(c.point.sessionId);
              }
            }}
          >
            <circle cx={c.x} cy={c.y} r={16} fill="transparent" />
            {isSelected && (
              <circle cx={c.x} cy={c.y} r={10.5} fill={baseColor} opacity={0.2} />
            )}
            <circle
              cx={c.x}
              cy={c.y}
              r={radius}
              fill={fill}
              stroke={stroke}
              strokeWidth={strokeWidth}
            />
          </g>
        );
      })}
    </svg>
  );
};

interface SparklineProps {
  values: number[];
  direction?: 'up' | 'down' | 'flat' | null;
}

export const Sparkline: React.FC<SparklineProps> = ({ values, direction }) => {
  if (values.length < 2) {
    return (
      <span className="sparkline-placeholder" aria-hidden="true">
        —
      </span>
    );
  }

  const width = 68;
  const height = 26;
  const padX = 4;
  const padY = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const coords = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * (width - padX * 2);
    const y =
      max === min
        ? height / 2
        : height - padY - ((v - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const pointsAttr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  const color =
    direction === 'up'
      ? 'var(--accent-green)'
      : direction === 'down'
        ? 'var(--accent-red)'
        : 'var(--accent-amber)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="sparkline-svg"
      aria-hidden="true"
    >
      <polyline
        points={pointsAttr}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r={2.6} fill={color} />
    </svg>
  );
};
