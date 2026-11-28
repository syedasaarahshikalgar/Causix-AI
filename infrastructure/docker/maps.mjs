import fs from "node:fs";
import path from "node:path";
const out = [];
let total = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.isFile() && /\.(js|map)$/.test(entry.name)) {
      const size = fs.statSync(file).size;
      if (size > 2 * 1024 * 1024 || total + size > 10 * 1024 * 1024) continue;
      total += size;
      out.push({
        file: path.relative("/app", file),
        content: fs.readFileSync(file, "base64"),
      });
    }
  }
}
walk("/app/dist");
console.log(JSON.stringify(out));
