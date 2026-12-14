# ReconAI design system

**Direction:** calm, precise, dense with data but easy to scan, in the spirit of Stripe Dashboard, Linear, Mercury and Ramp. Neutral slate surfaces carry the data; one indigo accent marks what you can act on; green, amber, red and blue appear only when they mean something.

Everything below lives in three places:

- **Tokens:** CSS variables in `src/index.css` (light and dark), exposed to Tailwind in `tailwind.config.js`.
- **Primitives:** `src/components/ui/` (Button, Badge, Card, Input, Dialog/SidePanel, Tabs, Tooltip, Dropdown, Progress, Skeleton).
- **Product components:** `src/components/shared.tsx` and `src/components/charts.tsx`.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | slate-50 `#F8FAFC` | `#0D111A` | Page |
| `--card` | white | `#131925` | Cards, tables |
| `--border` | slate-200 | `#252B38` | 1 px resting borders |
| `--border-strong` | slate-300 | `#363D4D` | Inputs, outline buttons |
| `--foreground` | slate-900 | slate-100 | Body text |
| `--muted-foreground` | slate-600 (7.6 : 1) | (≈ 9 : 1) | Secondary text |
| `--subtle-foreground` | slate-500 (4.8 : 1) | (≈ 5.6 : 1) | Captions, axis ticks only |
| `--primary` | indigo-600 `#4F46E5` (6.3 : 1 with white) | indigo-400 `#818CF8` | The one accent: primary buttons, active nav, links, focus ring, chart series 1 |

**Semantic colours, used only for meaning.** Text shades are chosen to pass WCAG AA (≥ 4.5 : 1) on the card surface in both modes. Badges use a 10 % tint of the same colour with a 20 % inset ring, so they stay visible in dark mode.

| Token | Means | Light text | Dark text |
|---|---|---|---|
| `--success` | Matched, healthy, on track, approved | `#047A55` (5.4 : 1) | emerald-400 |
| `--warning` | Suggested, at risk, due, late | amber-700 `#B45309` (5.0 : 1) | amber-400 |
| `--danger` | Break, breached, rejected, missing | `#C81E1E` (5.9 : 1) | red-400 |
| `--info` | Informational, format changed | blue-600 (5.2 : 1) | blue-400 |

**Persona identity** (avatar and role chip only): Robin `--persona-robin` indigo, Keshav `--persona-keshav` teal, Pabitra `--persona-pabitra` amber.

**Charts** (`--chart-1…5`): an indigo ramp (1–3) followed by two neutrals (4–5). No chart uses more than five hues; semantic colours are used in a chart only when the series itself means healthy / at risk / breached.

## Typography

Inter Variable for everything, with tabular numbers (`tnum`) on by default so every amount, count, date and percentage lines up. JetBrains Mono only for identifiers (EXC-1005, RRN, UTR, GL codes) via `IdChip` or `font-mono`.

| Tailwind class | Size / line | Weight | Use |
|---|---|---|---|
| `text-display` | 40 / 48 | 600 | Landing hero only |
| `text-title` | 24 / 32 | 600 | Page title |
| `text-section` | 16 / 24 | 600 | Card and section titles |
| `text-metric` | 28 / 34 | 600 | KPI values |
| `text-body` | 14 / 20 | 400 | Body |
| `text-table` | 13 / 18 | 400 | Table cells, descriptions |
| `text-caption` | 12 / 16 | 400–500 | Captions, table headers, helper text |
| `text-micro` | 11 / 14 | 500 | Badges only |

## Spacing and shape

- 4 px grid. Cards use 24 px padding (`p-6`); sections are 32 px apart (`gap-8` / `mt-8`); KPI tiles use 20 px.
- Radius: 12 px cards and panels (`rounded-xl`), 8 px inputs and buttons (`rounded-md`), full for badges and chips.
- Borders: 1 px `--border` on resting surfaces; `--border-strong` on inputs and outline buttons.
- Shadows only on floating layers: popovers, dropdowns, tooltips, drawers, dialogs (`shadow-float`). Resting cards have none.
- Content is centred and capped at 1440 px.

## Motion

Framer Motion and Tailwind `animate-in`, 150–200 ms, ease-out: drawers slide 32 px, dialogs fade and scale from 98 %, pages fade and rise 4 px, KPI values count up, run-stepper ticks draw in. With `prefers-reduced-motion` every animation is reduced to an instant change (global rule in `index.css`; `useCountUp` and the stepper check it too).

## Components

| Component | Where | Notes |
|---|---|---|
| `PageHeader` | `shared.tsx` | Title, one-line description, primary action(s), optional `filters` row and interview quote (`why`). |
| `StatCard` (alias `Kpi`) | `shared.tsx` | Label, value with count-up, optional `delta` vs yesterday (arrow + green/red by `goodWhen`), optional `spark` sparkline. |
| `StatusBadge` | `shared.tsx` | One vocabulary: Matched, Suggested, Exception, Breached, Pending approval, Approved, Rejected, Rolled back, Late, Missing, Received, Format changed, Draft, Live, At risk, On track. |
| `ConfidencePill` (alias `Confidence`) | `shared.tsx` | 0–100 with a mini bar; ≥ 95 green (auto), 80–94 accent (suggestion), < 80 amber (low). `size="lg"` for the match panel. |
| `Amount` | `shared.tsx` | Every ₹ figure: `₹4,20,000` or `short` → `₹4.2 L`; tabular, `tone="auto"` colours signed values. |
| `IdChip` | `shared.tsx` | Monospace chip for IDs. |
| `DataTable` | `shared.tsx` + `.data-table` in `index.css` | Frame with title/toolbar, compact/comfortable density toggle (remembered), sticky header, hover rows (no zebra), right-aligned numbers, optional sticky first column, selection bar for bulk actions, footer for the pager. `SortHeader` adds sort icons; `FilterChip` and `ViewTabs` sit above it. |
| `EmptyState` | `shared.tsx` | Icon, one line, optional action. Every list has one. |
| `Skeleton`, `Spinner` | `ui/misc.tsx`, `shared.tsx` | Loading states. |
| `SidePanel` (alias `SheetContent`) | `ui/dialog.tsx` | Right-hand drawer with header, scroll body and focus trap. |
| `SectionCard` | `shared.tsx` | Card with section title, description and right-hand actions. |
| `AgeBar`, `SlaDot`, `SlaBadge`, `BreakBadge`, `LevelChip`, `Sparkline` | `shared.tsx` | Ageing bar with the SLA tick, SLA light, AI root cause with sparkle, escalation level. |
| Chart theme | `charts.tsx` | `CHART`, `SERIES`, `axisProps`, `gridProps`, `inrTick`, `tooltipStyle`, `legendProps`. |

## Accessibility

- Text contrast ≥ 4.5 : 1 in both modes (values above).
- Visible focus ring (2 px accent, 2 px offset) on every interactive element.
- Icon-only buttons have `aria-label`s; status is never colour-only (badges carry a word, the match panel uses ✓ / ~ / ✕ icons).
- The command palette (⌘K / Ctrl K), tables, drawers and dialogs work from the keyboard; drawers and dialogs trap focus and close on Esc.
