// In-process event bus. The Socket.io server forwards these to the browser (Live Agent Monitor).
import { EventEmitter } from "node:events";

export const bus = new EventEmitter();
bus.setMaxListeners(50);

const history = new Map(); // scanId -> events, so a page opened mid-scan can replay what it missed
const LIMIT = 3000;

export function emitAgent(scanId, agent, message, level = "info") {
  const event = { scanId, agent, message, level, time: new Date().toISOString() };
  const list = history.get(scanId) ?? [];
  list.push(event);
  if (list.length > LIMIT) list.shift();
  history.set(scanId, list);
  bus.emit("agent", event);
  return event;
}

export function emitPipeline(scanId, stages) {
  bus.emit("pipeline", { scanId, stages: stages.map((s) => ({ ...s })) });
}

export const getHistory = (scanId) => history.get(scanId) ?? [];
