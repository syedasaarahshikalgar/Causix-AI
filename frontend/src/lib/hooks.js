import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";

/** useApi(path, { interval }) -> { data, error, loading, reload }. Re-fetches when path changes; optional polling. */
export function useApi(path, { interval } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api.get(path);
      if (alive.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (alive.current) setState((s) => ({ ...s, error, loading: false }));
    }
  }, [path]);
  useEffect(() => {
    alive.current = true;
    setState((s) => ({ ...s, loading: Boolean(path) }));
    load();
    const t = interval ? setInterval(load, interval) : null;
    return () => { alive.current = false; if (t) clearInterval(t); };
  }, [load, interval, path]);
  return { ...state, reload: load };
}

/** Live agent events + pipeline stages for one scan: history replay first, then Socket.io. */
export function useLive(scanId) {
  const [events, setEvents] = useState([]);
  const [stages, setStages] = useState(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!scanId) { setEvents([]); setStages(null); return; }
    let on = true;
    setEvents([]);
    api.get(`/api/scans/${scanId}/events`).then((h) => on && setEvents(h)).catch(() => {});
    api.get(`/api/scans/${scanId}`).then((s) => on && setStages(s.stages)).catch(() => {});
    const socket = getSocket();
    const onAgent = (e) => e.scanId === scanId && setEvents((list) => (list.some((x) => x.time === e.time && x.message === e.message && x.agent === e.agent) ? list : [...list, e].slice(-1500)));
    const onPipe = (p) => p.scanId === scanId && setStages(p.stages);
    const up = () => setConnected(true);
    const down = () => setConnected(false);
    socket.on("agent", onAgent); socket.on("pipeline", onPipe); socket.on("connect", up); socket.on("disconnect", down);
    setConnected(socket.connected);
    return () => { on = false; socket.off("agent", onAgent); socket.off("pipeline", onPipe); socket.off("connect", up); socket.off("disconnect", down); };
  }, [scanId]);
  return { events, stages, connected };
}
