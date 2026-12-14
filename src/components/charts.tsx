/**
 * One chart theme for every Recharts chart: the accent plus neutral greys, light
 * gridlines, ₹ axes in lakh/crore and a readable tooltip. Colours come from CSS
 * variables, so charts follow light/dark mode with no extra code.
 */
import { inrShort } from "@/lib/format";

export const CHART = {
  accent: "hsl(var(--chart-1))",
  accent2: "hsl(var(--chart-2))",
  accent3: "hsl(var(--chart-3))",
  neutral: "hsl(var(--chart-4))",
  neutral2: "hsl(var(--chart-5))",
  grid: "hsl(var(--chart-grid))",
  success: "hsl(var(--success))",
  warning: "hsl(var(--warning))",
  danger: "hsl(var(--danger))",
  muted: "hsl(var(--muted-foreground))",
} as const;

/** Ordered series palette: accent ramp first, then neutrals. Never more than five hues. */
export const SERIES = [CHART.accent, CHART.accent2, CHART.accent3, CHART.neutral, CHART.neutral2] as const;

export const axisTick = { fontSize: 11, fill: "hsl(var(--subtle-foreground))" };
export const axisProps = { tick: axisTick, tickLine: false, axisLine: false } as const;
export const gridStroke = CHART.grid;
export const gridProps = { stroke: CHART.grid, strokeDasharray: "0", vertical: false } as const;
export const inrTick = (v: number) => (v === 0 ? "0" : inrShort(v));
export const tooltipStyle = {
  contentStyle: {
    background: "hsl(var(--popover))",
    border: "1px solid hsl(var(--border))",
    borderRadius: 8,
    fontSize: 12,
    color: "hsl(var(--popover-foreground))",
    boxShadow: "var(--shadow-float)",
    padding: "8px 10px",
    fontVariantNumeric: "tabular-nums",
  },
  labelStyle: { color: "hsl(var(--muted-foreground))", marginBottom: 4, fontWeight: 500 },
  itemStyle: { padding: 0 },
  cursor: { fill: "hsl(var(--secondary))", opacity: 0.7 },
};
export const legendProps = { iconType: "circle" as const, iconSize: 8, wrapperStyle: { fontSize: 12, color: "hsl(var(--muted-foreground))" } };
