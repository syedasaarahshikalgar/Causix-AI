// In-process event bus. The Socket.io server forwards these to the browser (Live Agent Monitor).
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { AgentEventSchema, AgentTaskSchema } from "../../shared/schemas.js";

export const bus = new EventEmitter();
bus.setMaxListeners(50);

const history = new Map(); // scanId -> events, so a page opened mid-scan can replay what it missed
const LIMIT = 3000;
const eventFile = (scanId) => {
  if (!/^[\w-]+$/.test(scanId)) return null;
  return path.join(config.dataDir, "events", `${scanId}.jsonl`);
};
function replay(scanId) {
  if (history.has(scanId)) return history.get(scanId);
  let list = [];
  try {
    const file = eventFile(scanId);
    if (file)
      list = fs
        .readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .slice(-LIMIT)
        .flatMap((line) => {
          try {
            const result = AgentEventSchema.safeParse(JSON.parse(line));
            return result.success ? [result.data] : [];
          } catch {
            return [];
          }
        });
  } catch {
    /* First event in this scan. */
  }
  history.set(scanId, list);
  return list;
}

export function emitAgent(scanId, agent, message, level = "info") {
  const list = replay(scanId);
  const event = AgentEventSchema.parse({
    scanId,
    agent,
    message,
    level,
    time: new Date().toISOString(),
    sequence: (list.at(-1)?.sequence ?? 0) + 1,
  });
  list.push(event);
  if (list.length > LIMIT) list.shift();
  history.set(scanId, list);
  const file = eventFile(scanId);
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (event.sequence % LIMIT === 0)
      fs.writeFileSync(
        file,
        list.map((e) => JSON.stringify(e)).join("\n") + "\n",
      );
    else fs.appendFileSync(file, JSON.stringify(event) + "\n");
  }
  bus.emit("agent", event);
  return event;
}

export function emitPipeline(scanId, stages) {
  for (const stage of stages)
    AgentTaskSchema.parse({
      scanId,
      agent: stage.name,
      status: stage.status,
      detail: stage.detail,
    });
  bus.emit("pipeline", { scanId, stages: stages.map((s) => ({ ...s })) });
}

export const getHistory = (scanId) => replay(scanId);
