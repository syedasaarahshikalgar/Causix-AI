# Open-source components

Causix uses these upstream projects instead of depending on a large model for browser navigation or defect detection.

| Package                                                                    | Role                                                | Upstream license |
| -------------------------------------------------------------------------- | --------------------------------------------------- | ---------------- |
| [Playwright](https://github.com/microsoft/playwright)                      | Chromium navigation, runtime events and screenshots | Apache-2.0       |
| [axe-core and @axe-core/playwright](https://github.com/dequelabs/axe-core) | Complementary accessibility checks                  | MPL-2.0          |
| [parse5](https://github.com/inikulin/parse5) | HTML parsing with source locations in hosted mode | MIT |
| [libSQL client](https://github.com/tursodatabase/libsql-client-ts) | Persistent SQLite-compatible hosted accounts/history | MIT |
| [ESLint](https://github.com/eslint/eslint)                                 | JavaScript static analysis                          | MIT              |
| [source-map](https://github.com/mozilla/source-map)                        | Vite bundle-to-source mapping                       | BSD-3-Clause     |
| [diff](https://github.com/kpdecker/jsdiff)                                 | Unified patch generation                            | BSD-3-Clause     |
| [fflate](https://github.com/101arrowz/fflate)                              | Bounded extraction of GitHub report archives        | MIT              |
| [Busboy](https://github.com/mscdex/busboy)                                 | Bounded streaming folder imports                    | MIT              |
| [Socket.IO](https://github.com/socketio/socket.io)                         | Local live events                                   | MIT              |
| [jsPDF](https://github.com/parallax/jsPDF)                                 | Browser PDF exports                                 | MIT              |
| [React](https://github.com/facebook/react)                                 | Workspace UI                                        | MIT              |
| [Vite](https://github.com/vitejs/vite)                                     | Frontend tooling                                    | MIT              |
| [Lucide](https://github.com/lucide-icons/lucide)                           | Interface icons                                     | ISC              |
| [LangGraph.js](https://github.com/langchain-ai/langgraphjs)                | Canonical local agent orchestration                 | MIT              |
| [Zod](https://github.com/colinhacks/zod)                                   | Validated request and stage contracts               | MIT              |

Upstream license files remain distributed with installed dependencies. axe-core is consumed as an unmodified dependency; no upstream source files are copied into the application. Follow upstream licensing terms when distributing dependencies or modifications. This inventory does not assign a new license to Causix itself.

The local sample uses deterministic checks and targeted patch rules. Gemini, Groq and Ollama are optional integrations. Docker Engine runs trusted, bounded project build/preview adapters.

Local account storage uses [Node.js built-in SQLite](https://nodejs.org/api/sqlite.html), with Node crypto for salted password hashing and opaque session tokens. No additional database npm package or external database service is required.
