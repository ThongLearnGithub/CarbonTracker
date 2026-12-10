import { useCallback, useEffect, useState, type FormEvent } from "react"
import { CircleAlert, Leaf, LogIn, ShieldCheck } from "lucide-react"
import AdminDashboard, { type Session } from "./AdminDashboard"
import { API_BASE_URL, ApiError, auth, checkHealth, messageOf, type LoginResponse } from "./api"
// Imported eagerly on purpose: browsers only allow the Google popup when it opens directly inside the click.
// Loading Firebase lazily after the click put an await in between and the popup was blocked.
import { firebaseSignOut, googleIdToken } from "./firebase"
import "./AdminDashboard.css"

const STORAGE_KEY = "carbon-admin-session"

function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

function writeSession(session: Session | null) {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked (private mode): the session simply lasts until the tab is reloaded.
  }
}

function LoginPage({
  notice,
  onLogin,
  onDemo,
}: {
  notice: string
  onLogin: (session: Session) => void
  onDemo: () => void
}) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState(notice)
  const [busy, setBusy] = useState(false)
  const [backend, setBackend] = useState<"checking" | "online" | "offline">("checking")

  useEffect(() => {
    let active = true
    checkHealth()
      .then((result) => active && setBackend(result.ok ? "online" : "offline"))
      .catch(() => active && setBackend("offline"))
    return () => {
      active = false
    }
  }, [])

  // Both sign-in methods end with a backend token; only administrator accounts may keep it.
  const run = async (signIn: () => Promise<LoginResponse>) => {
    setBusy(true)
    setError("")
    try {
      const result = await signIn()
      if (result.user.role !== "admin") {
        await auth.logout(result.access_token).catch(() => undefined)
        throw new Error(
          `${result.user.email} is not an administrator. Mobile users sign in with the Carbon Tracker app; ` +
            "an administrator can grant the admin role in User Management.",
        )
      }
      onLogin({ token: result.access_token, user: result.user })
    } catch (reason) {
      setError(messageOf(reason))
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(() => auth.login(email.trim(), password))
  }

  const signInWithGoogle = () =>
    run(async () => {
      // googleIdToken() calls signInWithPopup synchronously, still inside the click handler.
      const idToken = await googleIdToken()
      try {
        return await auth.firebase(idToken)
      } finally {
        await firebaseSignOut()
      }
    })

  return (
    <div className="admin-portal">
      <div className="login-page">
        <form className="login-card" onSubmit={submit}>
          <div className="logo-lockup">
            <span className="logo-mark">
              <Leaf size={23} strokeWidth={2.5} />
            </span>
            <div>
              <strong>Carbon Tracker</strong>
              <small>Admin Console</small>
            </div>
          </div>
          <h1>Administrator sign in</h1>
          <p className="login-lead">Manage mobile app accounts, trips and emission factors.</p>

          <span className={`environment ${backend === "online" ? "connected" : backend === "checking" ? "partial" : "unavailable"}`}>
            <i />
            {backend === "online" ? "Backend online" : backend === "checking" ? "Checking backend…" : `Backend offline (${API_BASE_URL})`}
          </span>

          {error && (
            <p className="login-error" role="alert">
              <CircleAlert size={15} /> {error}
            </p>
          )}

          <label>
            <span>Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <button className="button primary login-submit" type="submit" disabled={busy || !email || !password}>
            <LogIn size={16} /> {busy ? "Signing in…" : "Sign in"}
          </button>
          <div className="login-divider">
            <span>or</span>
          </div>
          <button className="button quiet login-submit google" type="button" disabled={busy} onClick={() => void signInWithGoogle()}>
            <svg viewBox="0 0 48 48" width="16" height="16" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Sign in with Google
          </button>
          <button className="button quiet login-submit" type="button" onClick={onDemo}>
            Explore with demo data
          </button>
          <p className="login-foot">
            <ShieldCheck size={13} /> Only accounts with the administrator role can sign in, by password or Google.
          </p>
        </form>
      </div>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(readSession)
  const [demo, setDemo] = useState(false)
  const [notice, setNotice] = useState("")

  const signOut = useCallback((message = "") => {
    setSession((current) => {
      if (current) void auth.logout(current.token).catch(() => undefined)
      return null
    })
    writeSession(null)
    setDemo(false)
    setNotice(message)
  }, [])

  // A stored session may have expired or lost its admin role since the last visit.
  useEffect(() => {
    const stored = readSession()
    if (!stored) return
    auth
      .me(stored.token)
      .then((user) => {
        if (user.role !== "admin") signOut("Your account no longer has administrator access.")
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status !== 0) signOut("Your session has expired. Please sign in again.")
      })
  }, [signOut])

  const handleSignOut = useCallback(() => signOut(), [signOut])
  const handleExpired = useCallback(
    () => signOut("Your session has expired or your access changed. Please sign in again."),
    [signOut],
  )

  if (session || demo) {
    return <AdminDashboard session={session} onSignOut={handleSignOut} onSessionExpired={handleExpired} />
  }
  return (
    <LoginPage
      notice={notice}
      onLogin={(next) => {
        writeSession(next)
        setNotice("")
        setSession(next)
      }}
      onDemo={() => setDemo(true)}
    />
  )
}
