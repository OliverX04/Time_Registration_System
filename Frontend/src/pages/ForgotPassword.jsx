import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { requestPasswordReset } from "../services/authService.js"

export default function ForgotPassword() {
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
                {message ? (
                    <p role="status">{message}</p>
                ) : (
                    <form onSubmit={submit}>
                        <p className="auth-subtitle">Enter your account email to request a single-use reset link.</p>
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
