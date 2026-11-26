// App-wide state: the dashboard summary (sidebar badge, connected repo) refreshed on an interval and on pipeline events.
import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";

const Ctx = createContext({ summary: null, refresh: () => {} });
export const useApp = () => useContext(Ctx);

export function AppStateProvider({ children }) {
  const [summary, setSummary] = useState(null);
  const refresh = useCallback(() => api.get("/api/dashboard").then(setSummary).catch(() => {}), []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 10000);
    const socket = getSocket();
    socket.on("pipeline", refresh);
    return () => { clearInterval(t); socket.off("pipeline", refresh); };
  }, [refresh]);
  return <Ctx.Provider value={{ summary, refresh }}>{children}</Ctx.Provider>;
}
