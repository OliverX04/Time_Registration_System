import ShareLink from "../components/ShareLink.jsx"
import AppLayout from "../components/AppLayout.jsx"
import { useEffect, useState } from "react"
import { getInvitationOptions, inviteSupervisor } from "../services/supervisorService.js"

function LocalLinkNotice({ origin }) {
    if (!origin || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)) return null
    return <p className="invitation-local">Open this link on the PC running Time Registration.</p>
}

function RegisterSupervisor() {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const [fieldErrors, setFieldErrors] = useState({})
    const [invitation, setInvitation] = useState(null)

    const [options, setOptions] = useState(null)
    const [origin, setOrigin] = useState("")
    const sendEmail = Boolean(options && options.mode !== "off" && origin)
    const mailpit = options?.mode === "mailpit"

    let hint = ""
    if (options?.error) hint = "Could not check email settings. You can still create a private link."
    else if (options?.mode === "off") hint = "Email is off. Share the link privately after creating it."
    else if (!origin) hint = "No address is available for email. You can still create a private link."
    else if (mailpit) hint = "Test mode sends the invitation to Mailpit only."

    const action = sendEmail ? (mailpit ? "Send to Mailpit" : "Send invitation") : "Create invitation link"

    useEffect(() => {
        let active = true
        getInvitationOptions().then(result => {
            if (!active) return
            const saved = sessionStorage.getItem("loginAddress")
            const selected = result.origins.find(item => new URL("/login", item.url).href === saved)
                ?? result.origins.find(item => item.url === window.location.origin)
                ?? result.origins[0]
            setOrigin(selected?.url ?? "")
            setOptions(result)
        }).catch(() => {
            if (active) setOptions({ mode: "off", origins: [], error: true })
        })
        return () => { active = false }
    }, [])

    async function handleSubmit(event) {
        event.preventDefault()

        if (busy) return

        setBusy(true)
        setError("")
        setFieldErrors({})

        const formData = new FormData(event.currentTarget)

        try {
            const result = await inviteSupervisor(
                formData.get("firstName"),
                formData.get("lastName"),
                formData.get("email"),
                sendEmail,
                origin || undefined
            )

            setInvitation(result)
        } catch (err) {
            setError(err.message)
            setFieldErrors(err.fieldErrors ?? {})
        } finally {
            setBusy(false)
        }
    }

    if (invitation) {
        const delivered = ["sent", "mailpit"].includes(invitation.delivery)
        const messages = {
            sent: "Invitation sent. Ask the recipient to check their inbox.",
            mailpit: "The invitation is in Mailpit. It was not sent to the recipient's inbox.",
            failed: "Email delivery could not be confirmed. Share the link privately.",
            unavailable: "Email was unavailable. Share the link privately.",
            manual: "Share this link privately with the recipient."
        }
        const link = <ShareLink token={invitation.token} origin={invitation.origin} />
        return (
            <AppLayout>
                <section className="auth-card register-supervisor-card">
                    <h1>Supervisor invitation</h1>
                    <p><strong>{invitation.email}</strong></p>
                    <p role="status">{messages[invitation.delivery]}</p>
                    <LocalLinkNotice origin={invitation.origin} />
                    <p>The link works once and expires {new Date(invitation.expiresAt).toLocaleString("en-GB", {
                        dateStyle: "short", timeStyle: "short"
                    })}.</p>
                    {delivered ? (
                        <details className="invitation-fallback">
                            <summary>{invitation.delivery === "mailpit" ? "Copy the test link" : "Didn’t receive the email?"}</summary>
                            {invitation.delivery === "sent" && <p>Check the spam folder or share this link privately.</p>}
                            {link}
                        </details>
                    ) : link}
                    <button className="auth-button" type="button" onClick={() => setInvitation(null)}>
                        Invite another Supervisor
                    </button>
                </section>
            </AppLayout>
        )
    }

    return (
        <AppLayout>
            <section className="auth-card register-supervisor-card">
                <h1>Invite a Supervisor</h1>
                <p className="auth-subtitle">
                    The recipient has 24 hours to choose their password.
                    Creating another link for the same email replaces the previous one.
                </p>
                {error && (
                    <p className="error-message" role="alert">
                        {error}
                    </p>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="name-row">
                        <div className="form-group">
                            <label htmlFor="firstName">First name</label>
                            <input id="firstName" name="firstName" type="text" disabled={busy} required
                                aria-invalid={Boolean(fieldErrors.firstName)}
                                aria-describedby={fieldErrors.firstName ? "firstName-error" : undefined} />
                            {fieldErrors.firstName && <p id="firstName-error" className="field-error">{fieldErrors.firstName}</p>}
                        </div>

                        <div className="form-group">
                            <label htmlFor="lastName">Last name</label>
                            <input id="lastName" name="lastName" type="text" disabled={busy} required
                                aria-invalid={Boolean(fieldErrors.lastName)}
                                aria-describedby={fieldErrors.lastName ? "lastName-error" : undefined} />
                            {fieldErrors.lastName && <p id="lastName-error" className="field-error">{fieldErrors.lastName}</p>}
                        </div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="email">Email</label>
                        <input id="email" name="email" type="email" disabled={busy} required
                            aria-invalid={Boolean(fieldErrors.email)}
                            aria-describedby={fieldErrors.email ? "email-error" : undefined} />
                        {fieldErrors.email && <p id="email-error" className="field-error">{fieldErrors.email}</p>}
                    </div>

                    {!options && <p role="status">Checking email settings…</p>}
                    {options?.origins.length > 1 && (
                        <div className="form-group">
                            <label htmlFor="invitation-origin">Address the recipient can open</label>
                            <select id="invitation-origin" value={origin} disabled={busy}
                                onChange={event => setOrigin(event.target.value)}>
                                {options.origins.map(item => (
                                    <option key={item.url} value={item.url}>{item.name} ({item.url})</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {options && hint && <p className="invitation-hint">{hint}</p>}
                    <LocalLinkNotice origin={origin} />
                    <button type="submit" className="auth-button" disabled={busy || !options}>
                        {busy ? "Creating invitation…" : action}
                    </button>
                </form>
            </section>
        </AppLayout>
    )
}

export default RegisterSupervisor
