// Firebase login (Google + email/password). Without VITE_FIREBASE_* the app runs in open demo mode, matching the backend.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { setTokenProvider } from "@/lib/api";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const authEnabled = Boolean(cfg.apiKey && cfg.projectId);
const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(authEnabled ? undefined : { name: "Demo user", email: "demo@causix.ai", demo: true });
  const [fb, setFb] = useState(null);

  useEffect(() => {
    if (!authEnabled) { setTokenProvider(async () => null); return; }
    let off = () => {};
    (async () => {
      const [{ initializeApp }, auth] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
      const instance = auth.getAuth(initializeApp(cfg));
      setFb({ auth, instance });
      setTokenProvider(async () => (instance.currentUser ? instance.currentUser.getIdToken() : null));
      off = auth.onAuthStateChanged(instance, (u) => setUser(u ? { name: u.displayName || u.email, email: u.email, photo: u.photoURL } : null));
    })();
    return () => off();
  }, []);

  const value = useMemo(() => ({
    user,
    loading: user === undefined,
    enabled: authEnabled,
    signInEmail: (email, pw) => fb.auth.signInWithEmailAndPassword(fb.instance, email, pw),
    signUpEmail: (email, pw) => fb.auth.createUserWithEmailAndPassword(fb.instance, email, pw),
    signInGoogle: () => fb.auth.signInWithPopup(fb.instance, new fb.auth.GoogleAuthProvider()),
    signOut: () => (fb ? fb.auth.signOut(fb.instance) : Promise.resolve()),
  }), [user, fb]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
