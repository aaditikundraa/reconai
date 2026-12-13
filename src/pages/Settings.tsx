import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Bot, ChevronRight, Eye, EyeOff, KeyRound, Moon, RotateCcw, ShieldCheck, Siren, Sun, FileCog, Trash2 } from "lucide-react";
import { SOURCE_LABEL, AUTO_MATCH_THRESHOLD, HIGH_RISK_AMOUNT, LOW_CONFIDENCE, FINANCE_WRITE_OFF_LIMIT, SLA_DAYS } from "@/lib/constants";
import { inrShort } from "@/lib/format";
import type { SourceKind } from "@/lib/types";
import { useApp } from "@/store/useApp";
import { PageHeader } from "@/components/shared";
import { ResetDemoButton } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";

export default function Settings() {
  const { apiKey, useClaude, setApiKey, theme, setTheme, templates } = useApp();
  const [key, setKey] = React.useState(apiKey);
  const [show, setShow] = React.useState(false);
  const [use, setUse] = React.useState(useClaude);
  const changed = key.trim() !== apiKey || use !== useClaude;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Assistant mode, appearance, controls and demo data." />

      <div className="space-y-5">
        <Link to="/settings/escalation" data-tour="settings-escalation" className="flex items-center gap-3 rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,.04)] transition hover:border-primary/40">
          <div className="rounded-lg bg-primary/10 p-2">
            <Siren className="h-4 w-4 text-primary" />
          </div>
          <div className="flex-1">
            <p className="font-semibold">Escalation matrix</p>
            <p className="text-sm text-muted-foreground">L1 → L2 → L3 by age and amount. Changes need maker-checker approval.</p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-4 w-4" /> Assistant mode
            </CardTitle>
            <CardDescription>
              The assistant works without any API key: it answers from the live reconciliation state with built-in rules. Add an Anthropic API key to let Claude answer free-form questions instead.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="api-key">Anthropic API key (optional)</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="api-key"
                    type={show ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    className="pl-8 font-mono"
                    placeholder="sk-ant-…"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                  />
                </div>
                <Button variant="outline" size="icon" aria-label={show ? "Hide key" : "Show key"} onClick={() => setShow(!show)}>
                  {show ? <EyeOff /> : <Eye />}
                </Button>
                {apiKey ? (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Remove key"
                    onClick={() => {
                      setKey("");
                      setUse(false);
                      setApiKey("", false);
                      toast.success("API key removed. The assistant is back in rule-based mode.");
                    }}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Stored only in this browser's localStorage and sent only to api.anthropic.com. Use a key with a low spending limit for demos. Model: Claude Opus 5.5, with server-side fallback enabled if a request is declined.
              </p>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <span>
                <span className="block text-sm font-medium">Use Claude for the assistant</span>
                <span className="block text-xs text-muted-foreground">If a Claude call fails, ReconAI falls back to the rule-based answer automatically.</span>
              </span>
              <Switch checked={use} disabled={!key.trim()} onCheckedChange={setUse} aria-label="Use Claude for the assistant" />
            </label>
            <div className="flex items-center gap-2">
              <Button
                disabled={!changed}
                onClick={() => {
                  setApiKey(key, use);
                  toast.success(use && key.trim() ? "Claude mode on. Ask the assistant anything." : "Saved. The assistant is in rule-based mode.");
                }}
              >
                Save
              </Button>
              <Badge variant={useClaude ? "success" : "secondary"}>{useClaude ? "Claude mode" : "Rule-based mode"}</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button variant={theme === "light" ? "default" : "outline"} onClick={() => setTheme("light")}>
              <Sun /> Light
            </Button>
            <Button variant={theme === "dark" ? "default" : "outline"} onClick={() => setTheme("dark")}>
              <Moon /> Dark
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" /> Controls in force
            </CardTitle>
            <CardDescription>Set by Northwind's reconciliation policy. Shown read-only in this demo.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {[
                ["Auto-accept threshold", `≥ ${AUTO_MATCH_THRESHOLD}% confidence`],
                ["High-risk approval", `> ${inrShort(HIGH_RISK_AMOUNT)}, confidence < ${LOW_CONFIDENCE}%, or any write-off`],
                ["Finance sign-off", `Write-offs above ${inrShort(FINANCE_WRITE_OFF_LIMIT)}`],
                ["Exception SLA", `${SLA_DAYS} days`],
                ["Maker-checker", "Nobody can approve their own proposal"],
                ["Reasons", "Mandatory on every manual action"],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col border-b py-1.5">
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileCog className="h-4 w-4" /> Saved mapping templates
            </CardTitle>
            <CardDescription>When a file's headers match a saved template, mapping is instant (100% confidence).</CardDescription>
          </CardHeader>
          <CardContent>
            {Object.keys(templates).length ? (
              <ul className="space-y-1.5 text-sm">
                {(Object.entries(templates) as [SourceKind, Record<string, string>][]).map(([src, t]) => (
                  <li key={src} className="flex items-center justify-between rounded-md border px-3 py-2">
                    <span className="font-medium">{SOURCE_LABEL[src]}</span>
                    <span className="text-xs text-muted-foreground">{Object.keys(t).length} columns mapped</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No templates yet. Tick “Save as template” when you confirm a mapping on the Workbench.</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-danger/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" /> Demo data
            </CardTitle>
            <CardDescription>Restore the original seed state. Do this before handing the app to someone new.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResetDemoButton variant="destructive" size="default" label="Reset demo data" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
