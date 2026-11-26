import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { AppStateProvider } from "@/lib/app-state";
import { Layout } from "@/components/Layout";
import { Loading } from "@/components/states";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Launcher from "@/pages/Launcher";
import Monitor from "@/pages/Monitor";
import Explorer from "@/pages/Explorer";
import BugDetail from "@/pages/BugDetail";
import Fixer from "@/pages/Fixer";
import GithubPanel from "@/pages/GithubPanel";
import Regression from "@/pages/Regression";
import History from "@/pages/History";
import Settings from "@/pages/Settings";

const ROUTES = [
  ["/", "Dashboard", "Overview of the latest scan", Dashboard],
  ["/launcher", "New scan", "Point Causix at a repository", Launcher],
  ["/monitor", "Live agent monitor", "Real-time feed from the agents", Monitor],
  ["/explorer", "Error explorer", "Every finding, filterable", Explorer],
  ["/explorer/:id", "Bug report", "Detail view", BugDetail],
  ["/fixer", "Code fixer", "Patches, PRs and verification", Fixer],
  ["/github", "GitHub integration", "Connection, triggers and route mapping", GithubPanel],
  ["/regression", "Regression view", "Scan-over-scan comparison", Regression],
  ["/history", "History & trends", "Every past scan", History],
  ["/settings", "Settings", "Account and guardrails", Settings],
];

function Gate() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Login />;
  return (
    <AppStateProvider>
      <Routes>
        {ROUTES.map(([path, title, subtitle, Page]) => (
          <Route key={path} path={path} element={<Layout title={title} subtitle={subtitle}><Page /></Layout>} />
        ))}
      </Routes>
    </AppStateProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  );
}
