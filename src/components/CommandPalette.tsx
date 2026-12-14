import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, CornerDownLeft, Search, Sparkles } from "lucide-react";
import { useApp } from "@/store/useApp";
import { useTxnMap } from "@/store/hooks";
import { uniqueOpen } from "@/lib/metrics";
import { BREAK_INFO } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./layout/nav";
import { Amount } from "./shared";
import { queueAssistantQuestion } from "./AssistantPanel";

type Item = { id: string; group: "Pages" | "Exceptions" | "Assistant"; label: React.ReactNode; hint?: React.ReactNode; icon: React.ElementType; run: () => void; text: string };

/** ⌘K / Ctrl K: jump to a page, open an exception by ID, or ask the assistant. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const nav = useNavigate();
  const exceptions = useApp((s) => s.exceptions);
  const openException = useApp((s) => s.openException);
  const setAssistant = useApp((s) => s.setAssistant);
  const txns = useTxnMap();
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
    }
  }, [open]);

  const items = React.useMemo<Item[]>(() => {
    const needle = q.trim().toLowerCase();
    const close = () => onOpenChange(false);
    const pages: Item[] = NAV_ITEMS.map((p) => ({
      id: `page-${p.to}`,
      group: "Pages",
      label: p.label,
      hint: p.group,
      icon: p.icon,
      text: `${p.label} ${p.keywords ?? ""}`.toLowerCase(),
      run: () => {
        close();
        nav(p.to);
      },
    }));
    const excs: Item[] = uniqueOpen(exceptions).map((e) => ({
      id: `exc-${e.id}`,
      group: "Exceptions",
      label: (
        <span className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[12px] font-medium">{e.id}</span>
          <span className="truncate text-muted-foreground">{txns[e.txnId]?.text ?? e.txnId}</span>
        </span>
      ),
      hint: <Amount value={e.amount} short />,
      icon: AlertTriangle,
      text: `${e.id} ${txns[e.txnId]?.text ?? e.txnId} ${BREAK_INFO[e.rootCause.type].label}`.toLowerCase(),
      run: () => {
        close();
        nav("/exceptions");
        window.setTimeout(() => openException(e.id), 50);
      },
    }));
    const pageHits = needle ? pages.filter((p) => p.text.includes(needle)) : pages;
    const excHits = needle ? excs.filter((e) => e.text.includes(needle)).slice(0, 8) : excs.slice(0, 5);
    const ask: Item[] = needle
      ? [
          {
            id: "ask",
            group: "Assistant",
            label: (
              <span className="truncate">
                Ask ReconAI: <span className="font-medium">“{q.trim()}”</span>
              </span>
            ),
            icon: Sparkles,
            text: needle,
            run: () => {
              close();
              queueAssistantQuestion(q.trim());
              setAssistant(true);
            },
          },
        ]
      : [];
    return [...excHits.length && /^exc|^\d/.test(needle) ? excHits : [], ...pageHits, ...(/^exc|^\d/.test(needle) ? [] : excHits), ...ask];
  }, [q, exceptions, txns, nav, onOpenChange, openException, setAssistant]);

  React.useEffect(() => setActive(0), [q]);
  React.useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[active]?.run();
    }
  };

  let lastGroup = "";
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[80] bg-slate-950/30 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 dark:bg-black/60" />
        <D.Content
          className="fixed left-1/2 top-[14vh] z-[80] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] data-[state=open]:duration-150"
          onKeyDown={onKey}
          aria-label="Command palette"
        >
          <D.Title className="sr-only">Search ReconAI</D.Title>
          <D.Description className="sr-only">Jump to a page, open an exception by ID, or ask the assistant.</D.Description>
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search pages, open EXC-1005, or ask a question…"
              className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
              role="combobox"
              aria-expanded
              aria-controls="cmdk-list"
              aria-activedescendant={items[active] ? `cmdk-${items[active].id}` : undefined}
            />
            <kbd className="rounded border bg-secondary px-1.5 py-0.5 font-sans text-micro text-muted-foreground">Esc</kbd>
          </div>
          <div ref={listRef} id="cmdk-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2 scroll-thin">
            {items.length === 0 ? <p className="px-3 py-8 text-center text-table text-muted-foreground">No results</p> : null}
            {items.map((it, i) => {
              const header = it.group !== lastGroup ? it.group : null;
              lastGroup = it.group;
              const Icon = it.icon;
              return (
                <React.Fragment key={it.id}>
                  {header ? <p className="px-3 pb-1 pt-3 text-caption font-medium text-subtle first:pt-1">{header}</p> : null}
                  <div
                    id={`cmdk-${it.id}`}
                    role="option"
                    aria-selected={i === active}
                    data-idx={i}
                    onMouseMove={() => setActive(i)}
                    onClick={it.run}
                    className={cn("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-body", i === active ? "bg-secondary text-foreground" : "text-foreground/90")}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", it.group === "Assistant" ? "text-primary" : "text-muted-foreground")} />
                    <span className="min-w-0 flex-1 truncate">{it.label}</span>
                    {it.hint ? <span className="shrink-0 text-caption text-muted-foreground">{it.hint}</span> : null}
                    {i === active ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-subtle" /> : <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-0" />}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
          <div className="flex items-center gap-4 border-t px-4 py-2 text-micro text-subtle">
            <span>↑↓ to move</span>
            <span>↵ to open</span>
            <span className="ml-auto">Type an exception ID, a page, or a question</span>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
