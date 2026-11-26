// Tiny demo shop with deliberate bugs, used to test the Causix agents end to end.
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || process.argv[2] || 5055);
const app = express();

app.get("/api/products", (req, res) => res.json([{ id: 1, name: "Desk lamp", price: 39 }, { id: 2, name: "Notebook", price: 9 }]));
// Bug: this endpoint is broken.
app.get("/api/cart/sync", (req, res) => res.status(500).json({ error: "cart service unavailable" }));

app.use("/src", express.static(path.join(here, "src")));
app.use(express.static(path.join(here, "public")));
app.listen(port, "0.0.0.0", () => console.log(`sample shop on http://localhost:${port}`));
