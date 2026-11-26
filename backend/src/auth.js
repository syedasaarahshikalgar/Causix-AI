// Firebase Authentication (free tier). Verifies ID tokens against Google's public keys, with no admin SDK needed.
// With FIREBASE_PROJECT_ID unset the API runs open, which is meant for local demos only.
import { config } from "./config.js";

export const authEnabled = Boolean(config.firebaseProjectId);
const DEMO_USER = { uid: "demo", email: "demo@causix.ai", name: "Demo user" };

let jwks;
export async function verifyToken(token) {
  if (!authEnabled) return DEMO_USER;
  if (!token) throw new Error("Missing token");
  const { createRemoteJWKSet, jwtVerify } = await import("jose");
  jwks ??= createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
  const { payload } = await jwtVerify(token, jwks, { issuer: `https://securetoken.google.com/${config.firebaseProjectId}`, audience: config.firebaseProjectId });
  return { uid: payload.sub, email: payload.email, name: payload.name ?? payload.email };
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization ?? "";
    req.user = await verifyToken(header.startsWith("Bearer ") ? header.slice(7) : null);
    next();
  } catch {
    res.status(401).json({ error: "Please sign in." });
  }
}
