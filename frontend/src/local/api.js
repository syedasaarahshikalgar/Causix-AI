import { HOSTED } from "./environment.mjs";
export async function api(path, { method = "GET", body, signal } = {}) {
  if (HOSTED && path === "/projects/import" && body instanceof FormData) {
    const uploaded = body.getAll("files");
    if (uploaded.length > 500) throw new Error("Hosted analysis supports up to 500 files. Select a smaller frontend folder.");
    const files = [];
    let bytes = 0;
    for (const file of uploaded) {
      const isText = /\.(?:html?|css|[cm]?jsx?|json)$/i.test(file.name) && !/(?:^|\/)(?:package-lock|npm-shrinkwrap)\.json$/.test(file.name);
      if (isText && file.size > 200 * 1024) throw new Error(`Source file ${file.name} exceeds the hosted limit of 200 KiB.`);
      bytes += isText ? file.size : 0;
      if (bytes > 2 * 1024 * 1024) throw new Error("Hosted analysis accepts up to 2 MiB of text source. Choose a smaller frontend.");
      files.push({ path: file.name, content: isText ? await file.text() : null });
    }
    body = { name: body.get("name"), files };
    if (new Blob([JSON.stringify(body)]).size > 3500000) throw new Error("This source snapshot is too large for the hosted API. Choose a smaller frontend.");
  }
  const form = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      ...(body !== undefined
        ? {
            body: form ? body : JSON.stringify(body),
            headers: form ? {} : { "Content-Type": "application/json" },
          }
        : {}),
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Error(
      HOSTED ? "The hosted service is unavailable. Check your connection and try again." : "The local server is unavailable. Run npm run dev from the project root.",
    );
  }
  const data = await response.json().catch(() => ({
    error:
      "The server returned an unexpected response. Restart npm run dev from the project root.",
  }));
  if (response.status === 401)
    window.dispatchEvent(new Event("causix:unauthorized"));
  if (!response.ok)
    throw Object.assign(
      new Error(data.error || "The request could not complete."),
      { status: response.status },
    );
  return data;
}
export const post = (path, body = {}) => api(path, { method: "POST", body });
export function saveFile(name, content, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function includedPath(relative) {
  return !relative
    .split("/")
    .some(
      (name) =>
        [
          "node_modules",
          ".git",
          "dist",
          "build",
          ".next",
          ".nuxt",
          ".cache",
          ".turbo",
          "coverage",
          "scan-output",
          ".vercel",
          ".idea",
          ".ssh",
          ".aws",
          ".DS_Store",
          "__pycache__",
          ".netrc",
          ".git-credentials",
          "credentials.json",
          "secrets.json",
          "id_rsa",
          "id_ed25519",
        ].includes(name) ||
        name.startsWith(".env") ||
        name.startsWith(".npmrc") ||
        name.startsWith(".yarnrc") ||
        /\.(pem|key|p12|pfx|sqlite|sqlite3|db)(?:-(?:wal|shm))?$/i.test(name),
    );
}
export function folderSelection(files) {
  const all = [...files];
  const name = all[0]?.webkitRelativePath.split("/")[0] || "Local frontend";
  const selected = all
    .map((file) => ({
      file,
      relative: file.webkitRelativePath.split("/").slice(1).join("/"),
    }))
    .filter((item) => item.relative && includedPath(item.relative));
  const bytes = selected.reduce((sum, { file }) => sum + file.size, 0);
  if (
    selected.length > 2000 ||
    bytes > 50 * 1024 * 1024 ||
    selected.some(({ file }) => file.size > 5 * 1024 * 1024)
  )
    throw new Error(
      "Choose a smaller frontend: at most 2,000 source files, 50 MiB total, and 5 MiB per file.",
    );
  if (!selected.length)
    throw new Error("This folder has no importable source files.");
  return {
    name,
    files: selected,
    bytes,
    ignored: all.length - selected.length,
  };
}
