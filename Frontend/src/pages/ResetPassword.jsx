import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { checkPasswordReset, logoutUser, resetPassword } from "../services/authService.js"

export default function ResetPassword() {
    const { hash } = useLocation()
    return (
        <main className="auth-page">
            <section className="auth-card">
                <h1>Reset password</h1>
                {hash ? <ResetForm key={hash} token={hash.slice(1)} /> : (
                    <p role="alert" className="error-message">Open the complete link in your reset email.</p>
                )}
                <p className="auth-switch"><Link to="/forgot-password">Request a new link</Link></p>
                <p className="auth-switch"><Link to="/login">Back to login</Link></p>
            </section>
        </main>
    )
}

function ResetForm({ token }) {
    const navigate = useNavigate()
    const [checked, setChecked] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    useEffect(() => {
        let active = true
        checkPasswordReset(token).then(() => {
            if (active) setChecked(true)
        }).catch(err => {
            if (active) setError(err.message)
        })
        return () => { active = false }
    }, [token])

    async function submit(event) {
        event.preventDefault()
        if (busy) return
        const form = new FormData(event.currentTarget)
        const password = form.get("password")
        if (password !== form.get("confirm")) {
            setError("The passwords do not match.")
            return
        }

        setBusy(true)
        setError("")
        try {
            await resetPassword(token, password)
            logoutUser()
            navigate("/login", { replace: true, state: { passwordChanged: true } })
        } catch (err) {
            if (err.status === 410) setChecked(false)
            setError(err.message)
        } finally {
            setBusy(false)
        }
    }

    if (!checked) return error
        ? <p role="alert" className="error-message">{error}</p>
        : <p role="status">Checking reset link…</p>

    return (
        <form onSubmit={submit}>
            <p className="auth-subtitle">Choose a new password. This signs you out on all devices.</p>
            <div className="form-group">
                <label htmlFor="password">New password</label>
                <input id="password" name="password" type="password" autoComplete="new-password" required disabled={busy} />
            </div>
            <div className="form-group">
                <label htmlFor="confirm">Confirm new password</label>
                <input id="confirm" name="confirm" type="password" autoComplete="new-password" required disabled={busy} />
            </div>
            {error && <p role="alert" className="error-message">{error}</p>}
            <button className="auth-button" disabled={busy}>{busy ? "Saving…" : "Reset password"}</button>
        </form>
    )
}
