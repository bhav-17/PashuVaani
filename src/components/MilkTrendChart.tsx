"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatLitres } from "@/lib/format";
import type { DailyMilkPoint } from "@/types/animal";

interface MilkTrendChartProps {
  data: DailyMilkPoint[];
  height?: number;
  emptyMessage?: string;
}

interface TooltipPayloadItem {
  value?: number;
  payload?: DailyMilkPoint;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-4 py-3 shadow-[0_8px_24px_rgba(31,27,22,0.08)]">
      <p className="font-mono text-xs text-[var(--ink-muted)]">{point.label}</p>
      <p className="mt-1 text-xl font-medium leading-none text-[var(--ink-primary)] tabular-nums">
        {formatLitres(point.totalLitres)}{" "}
        <span className="text-xs font-normal text-[var(--ink-muted)]">L</span>
      </p>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        {point.entriesCount === 0
          ? "No harvest logged"
          : `${point.entriesCount} ${point.entriesCount === 1 ? "animal" : "animals"} recorded`}
      </p>
    </div>
  );
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  payload?: DailyMilkPoint;
}

function RecordedDayDot({ cx, cy, payload }: CustomDotProps) {
  if (
    cx === undefined ||
    cy === undefined ||
    !payload ||
    payload.totalLitres <= 0
  ) {
    return null;
  }
  return (
    <circle
      cx={cx}
      cy={cy}
      r={3.5}
      fill="#FDFCF8"
      stroke="#193D2B"
      strokeWidth={1.75}
    />
  );
}

export function MilkTrendChart({
  data,
  height = 280,
  emptyMessage = "Daily milk production will appear here once your first yield is recorded.",
}: MilkTrendChartProps) {
  const hasAnyData = data.some((d) => d.totalLitres > 0);

  if (!hasAnyData) {
    return (
      <div
        style={{ minHeight: height }}
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--bg-page)] px-6 py-10 text-center"
      >
        <p className="text-base font-medium text-[var(--ink-primary)]">
          No harvest logged yet
        </p>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 12, right: 24, left: -12, bottom: 4 }}
        >
          <defs>
            <linearGradient id="pvYieldTint" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#193D2B" stopOpacity={0.12} />
              <stop offset="100%" stopColor="#193D2B" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="rgba(31, 27, 22, 0.08)"
            strokeDasharray="2 4"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{
              fill: "#696156",
              fontSize: 11,
              fontFamily: "var(--font-ibm-plex-mono), monospace",
            }}
            dy={8}
            minTickGap={24}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{
              fill: "#696156",
              fontSize: 11,
              fontFamily: "var(--font-ibm-plex-mono), monospace",
            }}
            tickFormatter={(v: number) => `${v.toFixed(1)}`}
            width={44}
          />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{
              stroke: "rgba(31, 27, 22, 0.22)",
              strokeWidth: 1,
              strokeDasharray: "3 3",
            }}
          />
          <Area
            type="monotone"
            dataKey="totalLitres"
            stroke="#193D2B"
            strokeWidth={2}
            fill="url(#pvYieldTint)"
            dot={<RecordedDayDot />}
            activeDot={{
              r: 5,
              fill: "#193D2B",
              stroke: "#FDFCF8",
              strokeWidth: 2,
            }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
