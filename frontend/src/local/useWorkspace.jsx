import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import { api } from "./api";
import { HOSTED } from "./environment.mjs";
import { workspaceDestination } from "./navigation.mjs";

export function useWorkspace() {
  const navigate = useNavigate(),
    location = useLocation();
  const [scans, setScans] = useState([]),
    [scan, setScan] = useState(null),
    [bugs, setBugs] = useState([]),
    [patches, setPatches] = useState([]),
    [events, setEvents] = useState([]);
  const [runtime, setRuntime] = useState(null),
    [checking, setChecking] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [connected, setConnected] = useState(false);
  const selectedId =
    new URLSearchParams(location.search).get("scan") || scans[0]?.id || null;
  const current = useRef(selectedId);
  current.current = selectedId;
  const generation = useRef(0);
  const refreshScans = useCallback(async () => {
    const data = await api("/scans");
    setScans(data);
    return data;
  }, []);
  const loadDetails = useCallback(async (id) => {
    if (!id) {
      setScan(null);
      setBugs([]);
      setPatches([]);
      setEvents([]);
      setError("");
      return;
    }
    const request = ++generation.current;
    const [run, findings, fixes, history] = await Promise.all([
      api(`/scans/${id}`),
      api(`/bugs?scanId=${id}`),
      api(`/patches?scanId=${id}`),
      api(`/scans/${id}/events`),
    ]);
    if (request !== generation.current || id !== current.current) return;
    setScan(run);
    setBugs(findings.bugs);
    setPatches(fixes.patches);
    setEvents(history);
    setError("");
  }, []);
  const checkRuntime = useCallback(async () => {
    setChecking(true);
    try {
      const data = await api("/runtime/status");
      setRuntime(data);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  }, []);
  const refresh = useCallback(async () => {
    try {
      const latest = await refreshScans();
      if (current.current && latest.some(run => run.id === current.current)) await loadDetails(current.current);
      else await loadDetails(null);
    } catch (err) {
      setError(err.message);
    }
  }, [refreshScans, loadDetails]);
  useEffect(() => {
    refreshScans()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    checkRuntime();
  }, [refreshScans, checkRuntime]);
  useEffect(() => {
    setScan(null);
    setBugs([]);
    setPatches([]);
    setEvents([]);
    setLoading(true);
    loadDetails(selectedId)
      .catch((err) => { if (current.current === selectedId) setError(err.message); })
      .finally(() => setLoading(false));
    return () => {
      generation.current++;
    };
  }, [selectedId, loadDetails]);
  useEffect(() => {
    if (HOSTED) { setConnected(true); return; }
    const socket = io(window.location.origin, { reconnectionDelayMax: 3000 });
    let timer;
    socket.on("connect", () => {
      setConnected(true);
      refresh();
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("agent", (event) => {
      if (event.scanId === current.current)
        setEvents((list) =>
          list.some(
            (e) => e.sequence === event.sequence && e.time === event.time,
          )
            ? list
            : [...list, event].slice(-3000),
        );
    });
    socket.on("pipeline", (event) => {
      if (event.scanId === current.current)
        setScan((run) => (run ? { ...run, stages: event.stages } : run));
    });
    socket.on("record", () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 350);
    });
    return () => {
      clearTimeout(timer);
      socket.close();
    };
  }, [refresh]);
  const active = scans.find((run) =>
    ["queued", "running"].includes(run.status),
  );
  useEffect(() => {
    const timer = setInterval(refresh, active || !connected ? 3000 : 15000);
    return () => clearInterval(timer);
  }, [active?.id, connected, refresh]);
  const go = useCallback(
    (page, id = current.current, extra = {}) => {
      navigate(workspaceDestination(page, id, extra));
    },
    [navigate],
  );
  const openedScan = async (run) => {
    await refreshScans();
    go("/monitor", run.id);
  };
  return {
    scans,
    scan,
    bugs,
    patches,
    events,
    runtime,
    checking,
    loading,
    error,
    connected,
    selectedId,
    active,
    go,
    openedScan,
    refresh,
    checkRuntime,
    dismissError: () => setError(""),
  };
}
