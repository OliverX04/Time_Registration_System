import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { acceptSupervisorInvitation, checkSupervisorInvitation } from "../services/supervisorService.js"

export default function AcceptSupervisorInvitation() {
    const { hash, state } = useLocation()
    return (
        <main className="auth-page">
            <section className="auth-card">
                <h1>Set up your Supervisor account</h1>
                {hash ? (
                    <InvitationForm key={hash} token={hash.slice(1)} />
                ) : state?.acceptedEmail ? (
                    <p role="status">Account created. You can now log in with {state.acceptedEmail}.</p>
                ) : (
                    <p role="alert">Open the complete invitation link shared by your Supervisor.</p>
                )}
                <p className="auth-switch"><Link to="/login">Log in</Link></p>
            </section>
        </main>
    )
}

function InvitationForm({ token }) {
    const navigate = useNavigate()
    const [emailHint, setEmailHint] = useState("")
    const [checkError, setCheckError] = useState(null)
    const [attempt, setAttempt] = useState(0)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    useEffect(() => {
        let current = true
        checkSupervisorInvitation(token).then(
            result => { if (current) setEmailHint(result.emailHint) },
            err => { if (current) setCheckError(err) }
        )
        return () => { current = false }
    }, [token, attempt])

    async function handleSubmit(event) {
        event.preventDefault()
        if (busy) return
        const form = new FormData(event.currentTarget)
        const password = form.get("password")
        if (password !== form.get("confirmPassword")) {
            setError("The passwords do not match.")
            event.currentTarget.elements.confirmPassword.focus()
            return
        }
        setBusy(true)
        setError("")
        try {
            const { email } = await acceptSupervisorInvitation(token, password)
            if (window.location.pathname === "/accept-invitation" && window.location.hash === `#${token}`) {
                navigate("/accept-invitation", { replace: true, state: { acceptedEmail: email } })
            }
        } catch (err) {
            if ([409, 410].includes(err.status)) setCheckError(err)
            else setError(err.message)
        } finally {
            setBusy(false)
        }
    }

    if (checkError) return (
        <>
            <p className="error-message" role="alert">{checkError.status ? checkError.message : "Could not check the invitation. Check your connection and try again."}</p>
            {![409, 410].includes(checkError.status) && (
                <button type="button" className="auth-button" onClick={() => { setCheckError(null); setAttempt(value => value + 1) }}>Try again</button>
            )}
        </>
    )
    if (!emailHint) return <p role="status">Checking invitation…</p>
    return (
        <form onSubmit={handleSubmit}>
            <p>Invitation for <strong>{emailHint}</strong></p>
            <div className="form-group">
                <label htmlFor="invitation-password">Choose a password</label>
                <input id="invitation-password" type="password" name="password" autoComplete="new-password" required disabled={busy} />
            </div>
            <div className="form-group">
                <label htmlFor="confirm-password">Confirm password</label>
                <input id="confirm-password" type="password" name="confirmPassword" autoComplete="new-password"
                    required disabled={busy} />
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="auth-button" type="submit" disabled={busy}>
                {busy ? "Creating account…" : "Create my account"}
            </button>
        </form>
    )
}
