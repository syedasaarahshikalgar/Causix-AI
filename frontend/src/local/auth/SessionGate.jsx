import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import { AuthLanding } from "./AuthLanding";
import "./auth.css";
import { accountRequest, safeReturnPath } from "./client.mjs";

export function SessionGate({ children }) {
  const [user, setUser] = useState(null),
    [checking, setChecking] = useState(true),
    [error, setError] = useState("");
  const location = useLocation(),
    navigate = useNavigate();
  const check = async () => {
    setChecking(true);
    setError("");
    try {
      const result = await accountRequest("session");
      setUser(result.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    check();
    const expired = () => setUser(null);
    window.addEventListener("causix:unauthorized", expired);
    return () => window.removeEventListener("causix:unauthorized", expired);
  }, []);
  const publicPage = ["/", "/login", "/signup"].includes(location.pathname);
  const returnTo = safeReturnPath(
    new URLSearchParams(location.search).get("next"),
  );
  if (checking)
    return (
      <div className="account-boot" role="status">
        <div className="account-boot-mark">
          c<span>✦</span>
        </div>
        <LoaderCircle className="spin" size={20} />
        <p>Opening your workspace…</p>
      </div>
    );
  if (error)
    return (
      <div className="account-boot">
        <h1>Let’s reconnect.</h1>
        <p role="alert">{error}</p>
        <button className="auth-submit" onClick={check}>
          Try again
        </button>
      </div>
    );
  if (!user && !publicPage)
    return (
      <Navigate
        replace
        to={`/login?next=${encodeURIComponent(safeReturnPath(location.pathname + location.search))}`}
      />
    );
  if (user && publicPage) return <Navigate replace to={returnTo} />;
  if (!user)
    return (
      <AuthLanding
        mode={location.pathname === "/signup" ? "signup" : "login"}
        onMode={(mode) =>
          navigate(
            `/${mode === "signup" ? "signup" : "login"}?next=${encodeURIComponent(returnTo)}`,
          )
        }
        onAuthenticated={(value) => {
          setUser(value);
          navigate(returnTo, { replace: true });
        }}
      />
    );
  const logout = async () => {
    await accountRequest("logout", {});
    setUser(null);
    // Reload after the server clears the HttpOnly cookie. This also disposes
    // polling, socket connections and any pending scan state from this account.
    window.location.replace("/login");
  };
  return children({ user, logout });
}
