// Persistence. MongoDB Atlas when MONGODB_URI is set, otherwise a JSON file, so the project runs with zero setup.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { config } from "./config.js";
import { bus } from "./events.js";

export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`;

const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => v === undefined || doc[k] === v);

class FileStore {
  constructor(file) {
    this.file = file;
    this.timer = null;
    try {
      this.data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      this.data = { counters: {} };
    }
  }
  col(name) {
    return (this.data[name] ??= []);
  }
  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 100);
  }
  /** Atomic write (temp file + rename) so a crash mid-write never corrupts the file. */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.warn(`[store] could not write ${this.file}: ${err.message}`);
    }
  }
  async insert(name, doc) {
    this.col(name).push(doc);
    this.schedule();
    bus.emit("record", { collection: name, scanId: doc.scanId ?? (name === "scans" ? doc.id : null) });
    return doc;
  }
  async get(name, id) {
    return this.col(name).find((d) => d.id === id) ?? null;
  }
  async find(name, filter = {}) {
    return this.col(name).filter((d) => matches(d, filter));
  }
  async update(name, id, patch) {
    const doc = this.col(name).find((d) => d.id === id);
    if (!doc) return null;
    Object.assign(doc, patch);
    this.schedule();
    bus.emit("record", { collection: name, scanId: doc.scanId ?? (name === "scans" ? doc.id : null) });
    return doc;
  }
  async nextKey(name, start = 1000) {
    const n = (this.data.counters[name] ?? start - 1) + 1;
    this.data.counters[name] = n;
    this.schedule();
    return n;
  }
}

class MongoStore {
  constructor(db) {
    this.db = db;
  }
  c(name) {
    return this.db.collection(name);
  }
  strip(doc) {
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return rest;
  }
  async insert(name, doc) {
    await this.c(name).insertOne({ ...doc, _id: doc.id });
    return doc;
  }
  async get(name, id) {
    return this.strip(await this.c(name).findOne({ _id: id }));
  }
  async find(name, filter = {}) {
    const clean = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined));
    return (await this.c(name).find(clean).toArray()).map((d) => this.strip(d));
  }
  async update(name, id, patch) {
    const { id: _ignored, _id, ...fields } = patch;
    return this.strip(await this.c(name).findOneAndUpdate({ _id: id }, { $set: fields }, { returnDocument: "after" }));
  }
  async nextKey(name, start = 1000) {
    const res = await this.c("counters").findOneAndUpdate({ _id: name }, { $inc: { n: 1 }, $setOnInsert: {} }, { upsert: true, returnDocument: "after" });
    if (res.n < start) {
      await this.c("counters").updateOne({ _id: name }, { $set: { n: start } });
      return start;
    }
    return res.n;
  }
}

const ownership = new AsyncLocalStorage();
export const withOwner = (ownerId, action) => ownership.run(ownerId, action);
export const currentOwner = () => ownership.getStore();
const privateCollections = new Set(["projects", "scans", "bugs", "patches"]);

// Scope at the persistence boundary so list, detail, report and background
// pipeline queries all use the same ownership rule. Unowned legacy data stays
// on disk but is never silently assigned to the next person who logs in.
function scopedStore(base) {
  const visible = async (name, doc, owner, { includeDeleted = false } = {}) => {
    if (!doc) return false;
    if (name === "scans" && doc.deletedAt && !includeDeleted) return false;
    const parent = (name === "bugs" || name === "patches") && doc.scanId ? await base.get("scans", doc.scanId) : null;
    if (parent?.deletedAt && !includeDeleted) return false;
    if (!owner || !privateCollections.has(name)) return true;
    if (doc.ownerId) return doc.ownerId === owner;
    if ((name === "bugs" || name === "patches") && doc.scanId)
      return parent?.ownerId === owner;
    return false;
  };
  return {
    async get(name, id, options) {
      const doc = await base.get(name, id);
      return (await visible(name, doc, currentOwner(), options)) ? doc : null;
    },
    async find(name, filter = {}, options) {
      const docs = await base.find(name, filter), owner = currentOwner();
      const allowed = await Promise.all(docs.map((doc) => visible(name, doc, owner, options)));
      return docs.filter((_, index) => allowed[index]);
    },
    async insert(name, doc) {
      const owner = currentOwner();
      return base.insert(name, owner && privateCollections.has(name) ? { ...doc, ownerId: owner } : doc);
    },
    async update(name, id, patch, options) {
      if (!(await this.get(name, id, options))) return null;
      const { ownerId: _ignored, ...fields } = patch;
      return base.update(name, id, fields);
    },
    nextKey: (...args) => base.nextKey(...args),
    flush: () => base.flush?.(),
  };
}
export let store;
export const nextKey = (name, start) => store.nextKey(name, start);

export async function initStore({ local = false } = {}) {
  if (config.mongoUri && !local) {
    const { MongoClient } = await import("mongodb");
    const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
    await client.connect();
    store = new MongoStore(client.db(config.mongoDb));
    console.log("[store] connected to MongoDB");
  } else {
    store = new FileStore(path.join(config.dataDir, "db.json"));
    console.log("[store] No MONGODB_URI set, using local JSON file store");
  }
  store = scopedStore(store);
  return store;
}
