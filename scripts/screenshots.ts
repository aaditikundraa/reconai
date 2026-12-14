/**
 * Captures the report screenshots into docs/screenshots/ from the production build.
 *
 *   npx tsx --tsconfig tsconfig.node.json scripts/screenshots.ts          (or: npm run screenshots)
 *   SKIP_BUILD=1 … to reuse an existing dist/
 *
 * 1440 × 900, light mode, device scale factor 2. Starts from "Reset demo data" so every shot uses
 * the clean seed state, then walks the guided demo (which drives the app the same way a user
 * would) and takes the non-tour shots with the tour card, highlight rings and toasts hidden.
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright";

const PORT = 4173;
const BASE = `http://localhost:${PORT}`;
const OUT = path.resolve(process.env.SHOTS_DIR ?? "docs/screenshots");
fs.mkdirSync(OUT, { recursive: true });

const HIDE_ID = "shot-hide";
const HIDE_CSS = `[data-tour-card]{visibility:hidden!important}
.tour-highlight{z-index:auto!important;--tw-ring-shadow:0 0 #0000!important;--tw-ring-offset-shadow:0 0 #0000!important;box-shadow:none!important;animation:none!important}
[data-sonner-toaster]{display:none!important}`;
const TOASTS_ONLY = `[data-sonner-toaster]{display:none!important}`;

async function startServer(): Promise<ChildProcess> {
  if (!process.env.SKIP_BUILD) execSync("npm run build", { stdio: "inherit" });
  const proc = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "pipe" });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) return proc;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill();
  throw new Error("vite preview did not start");
}

async function style(p: Page, css: string | null) {
  await p.evaluate(
    ([id, c]) => {
      document.getElementById(id!)?.remove();
      if (c) {
        const s = document.createElement("style");
        s.id = id!;
        s.textContent = c;
        document.head.appendChild(s);
      }
    },
    [HIDE_ID, css],
  );
}

const shots: string[] = [];
/** full-viewport shot (or an element crop) with the tour hidden unless `tour` is set */
async function shot(p: Page, name: string, opts: { el?: Locator; tour?: boolean; settle?: number } = {}) {
  await style(p, opts.tour ? TOASTS_ONLY : HIDE_CSS);
  await p.waitForTimeout(opts.settle ?? 900);
  const file = path.join(OUT, name);
  if (opts.el) await opts.el.screenshot({ path: file, animations: "disabled" });
  else await p.screenshot({ path: file, animations: "disabled" });
  await style(p, null);
  shots.push(name);
  console.log("  ✓", name);
}

const tid = (p: Page, id: string) => p.locator(`[data-tour="${id}"]`).first();
const card = (p: Page) => p.locator("[data-tour-card]");

async function tourTitle(p: Page) {
  return (await card(p).locator("h3").innerText()).trim();
}
/** run the current step's "Do it for me" action */
async function doStep(p: Page, wait = 1500) {
  const btn = card(p).locator("button", { hasText: /Do it for me|Sign in|Load|Run|Open|Propose|Switch|Select|Approve|backtest|Ask|Apply|Re-run/ });
  if (await btn.count()) {
    await btn.first().click();
    await p.waitForTimeout(wait);
  }
}
async function next(p: Page, expectTitle?: RegExp) {
  await card(p).locator("button", { hasText: /^(Next|Finish)/ }).click();
  await p.waitForTimeout(900);
  if (expectTitle) {
    const t = await tourTitle(p);
    if (!expectTitle.test(t)) throw new Error(`tour is on “${t}”, expected ${expectTitle}`);
  }
}
async function closeOverlay(p: Page) {
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
}
/** the drawer/dialog that contains an element */
const dialogOf = (p: Page, inner: string) => p.locator(`[role="dialog"]:has(${inner})`).last();

async function resetDemo(p: Page) {
  await p.goto(BASE + "/");
  await p.getByRole("button", { name: "Reset demo data" }).first().click();
  await p.getByRole("button", { name: "Reset everything" }).click();
  await p.waitForTimeout(600);
  await p.goto(BASE + "/");
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch();
  const errors: string[] = [];
  try {
    // ------------------------------------------------------------------ light mode, guided demo
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
    await ctx.addInitScript(() => {
      if (!localStorage.getItem("reconai-theme")) localStorage.setItem("reconai-theme", JSON.stringify("light"));
    });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await resetDemo(p);

    await shot(p, "01-landing-roles.png");

    await tid(p, "start-tour").click();
    await p.waitForTimeout(800);
    await doStep(p); // sign in as Robin
    await next(p, /loads today's files/);
    await doStep(p, 2500); // load the four sample files

    // 02: upload the changed-format switch file → mapping screen
    await tid(p, "try-v2").click();
    await tid(p, "mapping-banner").waitFor();
    await shot(p, "02-upload-mapping-changed-format.png", { settle: 1200 });
    await tid(p, "mapping-confirm").click();
    await p.waitForTimeout(1000);

    // 16: today's files (switch now shows "Format changed — auto-mapped")
    await tid(p, "todays-files").scrollIntoViewIfNeeded();
    await shot(p, "16-expected-files.png", { el: tid(p, "todays-files") });
    await p.evaluate(() => window.scrollTo(0, 0));

    await next(p, /Run the matching engine/);
    await doStep(p, 5500);
    await shot(p, "03-run-stepper-result.png");
    await closeOverlay(p);

    await next(p, /explainable match/);
    await doStep(p, 1500);
    await shot(p, "04-explainable-match.png", { el: dialogOf(p, '[data-tour="match-explanation"]') });
    await closeOverlay(p);

    await next(p, /Three-way/);
    await p.waitForTimeout(800);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "09-three-way.png", { settle: 1500 });

    // 08: the assistant, asked as Robin
    await tid(p, "assistant-button").click();
    await p.waitForTimeout(600);
    const box = p.getByPlaceholder(/Ask about breaks/);
    await box.fill("Why is the NEFT suspense account off?");
    await box.press("Enter");
    await p.waitForTimeout(1500);
    await shot(p, "08-assistant-suspense.png", { el: dialogOf(p, '[data-tour="assistant-messages"]') });
    await closeOverlay(p);

    await next(p, /past cases/);
    await p.waitForTimeout(800);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "05-exceptions-root-cause.png", { settle: 1200 });
    await doStep(p, 1500); // open EXC-1005
    const drawer = dialogOf(p, '[data-tour="similar-cases"]');
    await p.waitForTimeout(600);
    await drawer.evaluate((el) => el.querySelectorAll("*").forEach((n) => ((n as HTMLElement).scrollTop = 0)));
    await shot(p, "06-exception-drawer-root-cause.png", { el: drawer });
    await tid(p, "similar-cases").scrollIntoViewIfNeeded();
    await shot(p, "07-similar-past-cases.png", { el: tid(p, "similar-cases") });
    // 20: a guided-tour step with its "Why this exists" note
    await tid(p, "similar-cases").scrollIntoViewIfNeeded();
    await shot(p, "20-guided-tour-step.png", { tour: true });

    await next(p, /propose the write-off/);
    await doStep(p, 1800);
    await closeOverlay(p);
    await next(p, /Switch to Keshav/);
    await doStep(p, 1200);
    await next(p, /red on SLA/);
    await p.waitForTimeout(1200);
    await shot(p, "10-ops-dashboard.png", { settle: 1500 });
    await tid(p, "auto-assign").click();
    await p.waitForTimeout(1000);
    await shot(p, "11-auto-assign-preview.png");
    await closeOverlay(p);

    await next(p, /escalation lands/);
    await next(p, /outbox/);
    await p.waitForTimeout(800);
    await tid(p, "bell").click();
    await tid(p, "bell-panel").waitFor();
    await shot(p, "15-notifications-outbox.png", { settle: 1000 });
    await closeOverlay(p);

    await next(p, /Bulk approve is blocked/);
    await doStep(p, 1000); // select all, including the high-risk items
    await tid(p, "bulk-approve").hover();
    await p.waitForTimeout(1200);
    await shot(p, "12-approvals-bulk-blocked.png", { settle: 300 });

    await next(p, /Approve the write-off individually/);
    await doStep(p, 1500);
    await next(p, /Backtest a matching rule/);
    await doStep(p, 1800);
    await tid(p, "backtest-result").scrollIntoViewIfNeeded();
    await shot(p, "13-rule-backtest.png", { settle: 1500 });

    await next(p, /Switch to Pabitra/);
    await doStep(p, 1200);
    await next(p, /Finance signs off/);
    await doStep(p, 1500);
    await next(p, /Suspense drops/);
    await p.waitForTimeout(1200);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "17-finance-dashboard.png", { settle: 1500 });

    await next(p, /Ask the assistant/);
    await doStep(p, 1500);
    await closeOverlay(p);
    await next(p, /proposes rolling back/);
    await doStep(p, 1500);
    await next(p, /Keshav approves the rollback/);
    await doStep(p, 1500);
    await next(p, /re-runs the reconciliation/);
    await doStep(p, 2500);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "18-run-history-rollback.png", { settle: 1200 });

    await next(p, /audit trail/);
    await p.waitForTimeout(800);
    await next(p); // Finish
    await p.waitForTimeout(800);
    if (!p.url().endsWith("/audit")) await p.goto(BASE + "/audit");
    await shot(p, "19-audit-trail.png", { settle: 1200 });
    // 14: escalation matrix (taken after the tour, which otherwise keeps the page on its own step)
    await p.goto(BASE + "/settings/escalation");
    await p.waitForTimeout(1000);
    await shot(p, "14-escalation-matrix.png");
    await ctx.close();

    // ------------------------------------------------------------------ dark mode workbench
    const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark", reducedMotion: "reduce" });
    await dark.addInitScript(() => localStorage.setItem("reconai-theme", JSON.stringify("dark")));
    const d = await dark.newPage();
    d.on("pageerror", (e) => errors.push(e.message));
    await resetDemo(d);
    if (!(await d.evaluate(() => document.documentElement.classList.contains("dark")))) {
      await d.getByRole("button", { name: "Toggle dark mode" }).first().click();
    }
    await tid(d, "role-robin").dispatchEvent("click"); // toasts can sit over the header buttons
    await d.waitForTimeout(800);
    await tid(d, "load-samples").dispatchEvent("click"); // toasts can sit over the header buttons
    await d.waitForTimeout(2500);
    await tid(d, "run-recon").dispatchEvent("click"); // toasts can sit over the header buttons
    await d.waitForTimeout(5500);
    await closeOverlay(d);
    await d.evaluate(() => window.scrollTo(0, 0));
    await shot(d, "21-dark-mode-workbench.png", { settle: 1200 });
    await dark.close();
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`${shots.length} screenshots → ${path.relative(process.cwd(), OUT)}/`);
  if (errors.length) {
    console.log(`console errors (${errors.length}):`);
    errors.slice(0, 10).forEach((e) => console.log("  ", e.slice(0, 200)));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
