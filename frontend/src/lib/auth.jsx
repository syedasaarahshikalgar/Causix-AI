import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, setTokenProvider } from "@/lib/api";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const firebaseConfigured = Object.values(cfg).every(Boolean);
const demoRequested = import.meta.env.VITE_AUTH_MODE === "demo";
export const authMode = demoRequested ? "demo" : firebaseConfigured ? "firebase" : "local";
export const authEnabled = authMode !== "demo";

const LOCAL_TOKEN_KEY = "causix.localAuthToken";
const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

function saveLocalSession({ token, user }) {
  sessionStorage.setItem(LOCAL_TOKEN_KEY, token);
  setTokenProvider(async () => sessionStorage.getItem(LOCAL_TOKEN_KEY));
  return user;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [fb, setFb] = useState(null);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    if (authMode === "demo") {
      setTokenProvider(async () => null);
      setUser({ name: "Demo user", email: "demo@causix.ai", demo: true });
      return;
    }

    if (authMode === "local") {
      setTokenProvider(async () => sessionStorage.getItem(LOCAL_TOKEN_KEY));
      if (!sessionStorage.getItem(LOCAL_TOKEN_KEY)) {
        setUser(null);
        return;
      }
      api.get("/api/auth/me")
        .then(({ user: currentUser }) => setUser(currentUser))
        .catch((error) => {
          sessionStorage.removeItem(LOCAL_TOKEN_KEY);
          setTokenProvider(async () => null);
          setAuthError(error.offline ? error.message : "Your local session expired. Please sign in again.");
          setUser(null);
        });
      return;
    }

    let active = true;
    let off = () => {};
    (async () => {
      try {
        const [{ initializeApp }, auth] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
        const instance = auth.getAuth(initializeApp(cfg));
        if (!active) return;
        setFb({ auth, instance });
        setTokenProvider(async () => (instance.currentUser ? instance.currentUser.getIdToken() : null));
        off = auth.onAuthStateChanged(instance, (firebaseUser) => setUser(firebaseUser ? {
          uid: firebaseUser.uid,
          name: firebaseUser.displayName || firebaseUser.email,
          email: firebaseUser.email,
          photo: firebaseUser.photoURL,
        } : null));
      } catch (error) {
        console.error("Firebase Authentication initialization failed.", error);
        setAuthError("Firebase Authentication could not start. Check your frontend Firebase settings.");
        setUser(null);
      }
    })();
    return () => { active = false; off(); };
  }, []);

  const value = useMemo(() => ({
    user,
    loading: user === undefined,
    enabled: authEnabled,
    authMode,
    authError,
    signInEmail: async (email, password) => {
      if (authMode === "firebase") {
        if (!fb) throw new Error("Authentication is still initializing. Please try again.");
        return fb.auth.signInWithEmailAndPassword(fb.instance, email, password);
      }
      const session = await api.post("/api/auth/login", { email, password });
      const signedInUser = saveLocalSession(session);
      setAuthError("");
      setUser(signedInUser);
      return signedInUser;
    },
    signUpEmail: async (email, password) => {
      if (authMode === "firebase") {
        if (!fb) throw new Error("Authentication is still initializing. Please try again.");
        return fb.auth.createUserWithEmailAndPassword(fb.instance, email, password);
      }
      const session = await api.post("/api/auth/signup", { email, password });
      const signedUpUser = saveLocalSession(session);
      setAuthError("");
      setUser(signedUpUser);
      return signedUpUser;
    },
    signInGoogle: () => {
      if (authMode !== "firebase" || !fb) throw new Error("Google sign-in is only available with Firebase Authentication.");
      return fb.auth.signInWithPopup(fb.instance, new fb.auth.GoogleAuthProvider());
    },
    signOut: () => {
      if (authMode === "firebase") return fb ? fb.auth.signOut(fb.instance) : Promise.resolve();
      sessionStorage.removeItem(LOCAL_TOKEN_KEY);
      setTokenProvider(async () => null);
      setUser(null);
      return Promise.resolve();
    },
  }), [user, fb, authError]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
