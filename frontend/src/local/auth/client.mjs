import { HOSTED } from "../environment.mjs";
export function safeReturnPath(value) {
  if (value === "/saarah/birthday/wish") return value;
  return typeof value === "string" &&
    /^\/(new|history|settings|monitor|overview|findings|explorer|fixes|patches)(\?|$)/.test(value)
    ? value
    : "/new";
}
export async function accountRequest(path, body) {
  let response;
  try {
    response = await fetch(`/api/auth/${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      ...(path === "logout" ? { signal: AbortSignal.timeout(10000) } : {}),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  } catch (err) {
    if (path === "logout" && ["AbortError", "TimeoutError"].includes(err.name))
      throw new Error("Signing out took too long. Check your connection and try again.");
    throw new Error(
      HOSTED ? "Account service unavailable. Please check your connection and try again." : "The local server is unavailable. Start it with npm run dev, then try again.",
    );
  }
  // A session that has already expired does not need another successful revoke.
  if (path === "logout" && response.status === 401) return { ok: true };
  const result = await response.json().catch(() => ({
    error:
      "Account service unavailable. Restart npm run dev to load the latest backend.",
  }));
  if (!response.ok || result.error)
    throw new Error(result.error || "The request could not complete.");
  if (path === "logout" && result.ok !== true)
    throw new Error("Sign out was not confirmed. Please try again.");
  if (path !== "logout" && !Object.hasOwn(result, "user"))
    throw new Error(
      "The account service returned an unexpected response. Restart npm run dev and try again.",
    );
  return result;
}
