/**
 * Walks the whole guided demo on the production build, in light and dark mode,
 * and checks that every step highlights an on-screen target and that the page
 * logs no console errors. Run: npm run tour-check  (SKIP_BUILD=1 to reuse dist/).
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { chromium, type Page } from "playwright";

const PORT = 4174;
const BASE = `http://localhost:${PORT}`;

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

const card = (p: Page) => p.locator("[data-tour-card]");

async function title(p: Page) {
  return (await card(p).locator("h3").innerText()).trim();
}

/** The step's target is found when the overlay has put .tour-highlight on a visible element. */
async function highlighted(p: Page) {
  for (let i = 0; i < 10; i++) {
    const ok = await p.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".tour-highlight");
      return !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
    });
    if (ok) return true;
    await p.waitForTimeout(250);
  }
  return false;
}

async function run(theme: "light" | "dark") {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript((t) => localStorage.setItem("reconai-theme", JSON.stringify(t)), theme);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await p.goto(BASE + "/");
  await p.getByRole("button", { name: "Reset demo data" }).first().click();
  await p.getByRole("button", { name: "Reset everything" }).click();
  await p.waitForTimeout(500);
  await p.goto(BASE + "/");
  await p.locator('[data-tour="start-tour"]').first().click();
  await p.waitForTimeout(800);

  const rows: { n: number; title: string; target: boolean }[] = [];
  for (let n = 1; n <= 40; n++) {
    const t = await title(p);
    const target = await highlighted(p);
    rows.push({ n, title: t, target });
    // the step's action button sits between Back and Next ("Load the sample files", "Open a match"…)
    const doIt = card(p).locator("button", { hasText: /\w/ }).filter({ hasNotText: /\b(Back|Next|Finish)\b/ });
    if (await doIt.count()) {
      await doIt.last().click();
      await p.waitForTimeout(1800);
    }
    if (!target) rows[rows.length - 1].target = await highlighted(p);
    console.log(`  [${theme}] ${n} ${rows[rows.length - 1].target ? "ok" : "NO TARGET"} ${t}`);
    const nextBtn = card(p).locator("button", { hasText: /^(Next|Finish)/ });
    const label = (await nextBtn.innerText()).trim();
    await nextBtn.click();
    await p.waitForTimeout(800);
    if (/^Finish/.test(label)) break;
  }
  await browser.close();
  return { rows, errors };
}

async function main() {
  const server = await startServer();
  let failed = false;
  try {
    for (const theme of ["light", "dark"] as const) {
      const { rows, errors } = await run(theme);
      console.log(`\n${theme} mode: ${rows.length} steps`);
      for (const r of rows) console.log(`  ${String(r.n).padStart(2)}  ${r.target ? "target ok " : "NO TARGET "} ${r.title}`);
      console.log(`  console errors: ${errors.length}`);
      errors.slice(0, 10).forEach((e) => console.log(`    ${e}`));
      if (errors.length || rows.some((r) => !r.target)) failed = true;
    }
  } finally {
    server.kill();
  }
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
