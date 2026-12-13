import * as React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { useApp } from "@/store/useApp";
import { AppShell } from "@/components/layout/AppShell";
import { HOME_FOR_ROLE } from "@/components/layout/nav";
import { USER_MAP } from "@/lib/constants";
import { TooltipProvider } from "@/components/ui/misc";
import { Skeleton } from "@/components/ui/misc";
import { ExceptionDrawer } from "@/components/ExceptionDrawer";
import { MatchDrawer } from "@/components/MatchDrawer";
import { ThreeWayDrawer } from "@/components/ThreeWayDrawer";
import { AssistantPanel } from "@/components/AssistantPanel";
import { TourOverlay } from "@/components/TourOverlay";
import Landing from "@/pages/Landing";

const Workbench = React.lazy(() => import("@/pages/Workbench"));
const Matches = React.lazy(() => import("@/pages/Matches"));
const Exceptions = React.lazy(() => import("@/pages/Exceptions"));
const Approvals = React.lazy(() => import("@/pages/Approvals"));
const Operations = React.lazy(() => import("@/pages/Operations"));
const Rules = React.lazy(() => import("@/pages/Rules"));
const Finance = React.lazy(() => import("@/pages/Finance"));
const Audit = React.lazy(() => import("@/pages/Audit"));
const Settings = React.lazy(() => import("@/pages/Settings"));
const About = React.lazy(() => import("@/pages/About"));
const ThreeWay = React.lazy(() => import("@/pages/ThreeWay"));
const Runs = React.lazy(() => import("@/pages/Runs"));
const EscalationMatrix = React.lazy(() => import("@/pages/EscalationMatrix"));
const Outbox = React.lazy(() => import("@/pages/Outbox"));
const Processes = React.lazy(() => import("@/pages/Processes"));
const NewProcess = React.lazy(() => import("@/pages/NewProcess"));

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

function RequireUser({ children }: { children: React.ReactNode }) {
  const user = useApp((s) => s.currentUser);
  if (!user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Home() {
  const user = useApp((s) => s.currentUser);
  const tour = useApp((s) => s.tour.active);
  // Signed-in users go to their role's home page, except while the tour is on its landing step.
  if (user && !tour) return <Navigate to={HOME_FOR_ROLE[USER_MAP[user].role]} replace />;
  return <Landing />;
}

export default function App() {
  const theme = useApp((s) => s.theme);
  const user = useApp((s) => s.currentUser);
  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <TooltipProvider delayDuration={150}>
      <React.Suspense fallback={<div className="p-8"><PageFallback /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          {!user ? <Route path="/about" element={<About />} /> : null}
          <Route
            element={
              <RequireUser>
                <AppShell />
              </RequireUser>
            }
          >
            <Route path="/workbench" element={<Workbench />} />
            <Route path="/matches" element={<Matches />} />
            <Route path="/three-way" element={<ThreeWay />} />
            <Route path="/runs" element={<Runs />} />
            <Route path="/exceptions" element={<Exceptions />} />
            <Route path="/approvals" element={<Approvals />} />
            <Route path="/operations" element={<Operations />} />
            <Route path="/rules" element={<Rules />} />
            <Route path="/processes" element={<Processes />} />
            <Route path="/processes/new" element={<NewProcess />} />
            <Route path="/finance" element={<Finance />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="/outbox" element={<Outbox />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/escalation" element={<EscalationMatrix />} />
            <Route path="/about" element={<About />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </React.Suspense>
      {user ? (
        <>
          <ExceptionDrawer />
          <MatchDrawer />
          <ThreeWayDrawer />
          <AssistantPanel />
        </>
      ) : null}
      <TourOverlay />
      <Toaster position="top-right" richColors closeButton theme={theme} />
    </TooltipProvider>
  );
}
