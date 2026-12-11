/** Shared chart styling so every chart reads as one system in light and dark mode. */
export const axisTick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
export const gridStroke = "hsl(var(--border))";
export const tooltipStyle = {
  contentStyle: { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" },
  labelStyle: { color: "hsl(var(--muted-foreground))", marginBottom: 4 },
  cursor: { fill: "hsl(var(--secondary))", opacity: 0.6 },
};
