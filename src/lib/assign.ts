/**
 * Smart assignment: distribute unassigned exceptions by analyst skill on the process, current load
 * and complexity — complex breaks only go to analysts who are strong on that process.
 */
import type { ReconException, User } from "./types";
import { ANALYSTS, PROCESS_MAP } from "./constants";

export interface AssignmentPlanItem {
  exceptionId: string;
  analystId: string;
  reason: string;
  score: number;
}

export function workload(exceptions: ReconException[]): Record<string, number> {
  const load: Record<string, number> = Object.fromEntries(ANALYSTS.map((a) => [a.id, 0]));
  for (const e of exceptions) if (e.assignee && isOpen(e) && e.assignee in load) load[e.assignee]++;
  return load;
}

export const isOpen = (e: ReconException) => e.status !== "resolved" && e.status !== "written_off";

export function planAutoAssign(exceptions: ReconException[], analysts: User[] = ANALYSTS): AssignmentPlanItem[] {
  const load = workload(exceptions);
  const todo = exceptions.filter((e) => isOpen(e) && !e.assignee).sort((a, b) => b.complexity - a.complexity || b.amount - a.amount);
  const plan: AssignmentPlanItem[] = [];
  for (const e of todo) {
    let best: { a: User; score: number; skill: number } | undefined;
    for (const a of analysts) {
      const skill = a.skills?.[e.process] ?? 0.3;
      const cap = a.capacity ?? 12;
      const util = load[a.id] / cap;
      if (util >= 1.15) continue;
      let score = skill * 10 - util * 7;
      if (e.complexity === 3 && skill < 0.8) score -= 12; // complex breaks need a specialist
      if (e.complexity === 1) score += (1 - skill) * 2; // simple breaks are good training for juniors
      if (!best || score > best.score) best = { a, score, skill };
    }
    if (!best) continue;
    load[best.a.id]++;
    const cx = e.complexity === 3 ? "complex" : e.complexity === 2 ? "medium" : "simple";
    plan.push({
      exceptionId: e.id,
      analystId: best.a.id,
      score: +best.score.toFixed(2),
      reason: `${cx} ${PROCESS_MAP[e.process].short} break → ${best.a.name.split(" ")[0]} (${Math.round(best.skill * 100)}% ${PROCESS_MAP[e.process].short} skill, load ${load[best.a.id] - 1}/${best.a.capacity})`,
    });
  }
  return plan;
}

export function imbalance(load: Record<string, number>): { warning: boolean; max: string; ratio: number } {
  const vals = Object.values(load);
  const avg = vals.reduce((s, v) => s + v, 0) / Math.max(1, vals.length);
  const [maxId, maxV] = Object.entries(load).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const ratio = avg ? maxV / avg : 0;
  return { warning: ratio > 1.6 && maxV >= 5, max: maxId, ratio };
}
