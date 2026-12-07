import useRecoveryStatus from "../hooks/useRecoveryStatus.js"
import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { requestPasswordReset } from "../services/authService.js"

export default function ForgotPassword() {
    const recovery = useRecoveryStatus()
    const { state } = useLocation()
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState("")
    const [error, setError] = useState("")

    async function submit(event) {
        event.preventDefault()
        if (busy) return
        const email = new FormData(event.currentTarget).get("email")
        setBusy(true)
        setError("")
        try {
            const result = await requestPasswordReset(email.trim())
            setMessage(result.message)
        } catch (err) {
            setError(err.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <main className="auth-page">
            <section className="auth-card">
                <h1>Forgot password?</h1>
                {!recovery ? <p role="status">Checking email availability…</p>
                : recovery.available === false ? (
                    <p role="status">Password recovery needs email. Ask a Supervisor to run Configure email.cmd on the host PC and restart the app.</p>
                ) : message ? (
                    <p role="status">{message}</p>
                ) : (
                    <form onSubmit={submit}>
                        <p className="auth-subtitle">Enter your account email to request a single-use reset link.</p>
                        {recovery.localInbox && <p>Test mode. Open the message in Mailpit on the host PC.</p>}
                        {recovery.unknown && <p>Could not check email settings. You can still try requesting a link.</p>}
                        <div className="form-group">
                            <label htmlFor="email">Email</label>
                            <input id="email" name="email" type="email" autoComplete="email" required
                                defaultValue={state?.email || ""} disabled={busy} />
                        </div>
                        {error && <p role="alert" className="error-message">{error}</p>}
                        <button className="auth-button" disabled={busy}>
                            {busy ? "Requesting link…" : "Send reset link"}
                        </button>
                    </form>
                )}
                <p className="auth-switch"><Link to="/login">Back to login</Link></p>
            </section>
        </main>
    )
}
