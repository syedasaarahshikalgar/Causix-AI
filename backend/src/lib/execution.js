import { AsyncLocalStorage } from "node:async_hooks";
export const execution = new AsyncLocalStorage();
export const withExecution = (signal, fn) => execution.run({ signal }, fn);
