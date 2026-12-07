import useRecoveryStatus from "../hooks/useRecoveryStatus.js"
import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { loginUser } from "../services/authService.js"

function Login() {
    const recovery = useRecoveryStatus()
    const { state } = useLocation()
    const [email, setEmail] = useState(state?.registeredEmail || "")
    const [password, setPassword] = useState("")
    const [error, setError] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)

    const navigate = useNavigate()

    async function handleLogin(event) {
        event.preventDefault()
        if (isSubmitting) return
        setIsSubmitting(true)
        setError("")

        try {
            const user = await loginUser(email, password)

            if (user.role === "INTERN") {
                navigate("/intern-dashboard")
            }

            if (user.role === "SUPERVISOR") {
                navigate("/supervisor-dashboard")
            }
        } catch (err) {
            setError(err.message)
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <main className="auth-page">
            <div className="auth-card">
                <h1>Time registration</h1>
                <p className="auth-subtitle">Log in with your email and password.</p>

                {state?.sessionEnded && <p role="status">Your session ended. Sign in again to continue.</p>}

                {state?.registeredEmail === email && (
                    <p className="success-message" role="status">
                        Account created. A Supervisor must activate your internship before you can log in.
                    </p>
                )}

                {state?.passwordChanged && (
                    <p className="success-message" role="status">
                        Password changed. Log in with your new password.
                    </p>
                )}

                {state?.databaseRestored && (
                    <p className="success-message" role="status">
                        {state.databaseRestored === "file"
                            ? "Database loaded. Log in with your credentials from the loaded file."
                            : "Database restored. Log in with your credentials from the selected backup."}
                    </p>
                )}

                <form onSubmit={handleLogin}>
                    <div className="form-group">
                        <label htmlFor="email">
                            Email
                        </label>

                        <input
                            id="email"
                            type="email"
                            autoComplete="username"
                            value={email}
                            onChange={(event) =>
                                setEmail(event.target.value)
                            }
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">
                            Password
                        </label>

                        <input
                            id="password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) =>
                                setPassword(event.target.value)
                            }
                            required
                        />
                    </div>

                    {error && (
                        <p className="error-message" role="alert">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        className="auth-button"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? "Signing in…" : "Log in"}
                    </button>
                </form>

                <p className="auth-switch">
                    {recovery?.available === false
                        ? "Forgot your password? Ask a Supervisor to enable email recovery."
                        : <Link to="/forgot-password" state={{ email }}>Forgot password?</Link>}
                </p>

                <p className="auth-switch">
                    Don't have an account?{" "}
                    <Link to="/register">
                        Create an Intern account
                    </Link>
                </p>
            </div>
        </main>
    )
}

export default Login
