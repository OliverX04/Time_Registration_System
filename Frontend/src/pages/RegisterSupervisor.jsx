import AppLayout from "../components/AppLayout.jsx"
import { formatDateTime } from "../services/dateFormat.js"
import { useRef, useState } from "react"
import { inviteSupervisor } from "../services/supervisorService.js"

function RegisterSupervisor() {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const [fieldErrors, setFieldErrors] = useState({})
    const [invitation, setInvitation] = useState(null)
    const [copyMessage, setCopyMessage] = useState("")
    const linkInput = useRef(null)

    async function handleSubmit(event) {
        event.preventDefault()

        if (busy) return

        setBusy(true)
        setError("")
        setFieldErrors({})
        setInvitation(null)
        setCopyMessage("")

        const form = event.currentTarget
        const formData = new FormData(form)

        try {
            const result = await inviteSupervisor(
                formData.get("firstName"),
                formData.get("lastName"),
                formData.get("email")
            )

            const link = new URL("/accept-invitation", window.location.origin)
            link.hash = result.token
            setInvitation({ email: result.email, link: link.href, expiresAt: result.expiresAt })
            form.reset()
        } catch (err) {
            setError(err.message)
            setFieldErrors(err.fieldErrors ?? {})
        } finally {
            setBusy(false)
        }
    }

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(invitation.link)
            setCopyMessage("Link copied.")
        } catch {
            linkInput.current?.select()
            setCopyMessage("Link selected. Copy it using your browser or keyboard.")
        }
    }
    return (
        <AppLayout>
            <section className="auth-card register-supervisor-card">
                <h1>Invite a Supervisor</h1>
                <p className="auth-subtitle">
                    Create a link and share it privately. The recipient chooses their own password.
                    Creating another link for the same email replaces the previous one.
                </p>
                {["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) && (
                    <p>To share with another device, open this page using the school PC’s network address first.</p>
                )}
                {error && (
                    <p className="error-message" role="alert">
                        {error}
                    </p>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="name-row">
                        <div className="form-group">
                            <label htmlFor="firstName">First name</label>
                            <input id="firstName" name="firstName" type="text" required
                                aria-invalid={Boolean(fieldErrors.firstName)}
                                aria-describedby={fieldErrors.firstName ? "firstName-error" : undefined} />
                            {fieldErrors.firstName && <p id="firstName-error" className="field-error">{fieldErrors.firstName}</p>}
                        </div>

                        <div className="form-group">
                            <label htmlFor="lastName">Last name</label>
                            <input id="lastName" name="lastName" type="text" required
                                aria-invalid={Boolean(fieldErrors.lastName)}
                                aria-describedby={fieldErrors.lastName ? "lastName-error" : undefined} />
                            {fieldErrors.lastName && <p id="lastName-error" className="field-error">{fieldErrors.lastName}</p>}
                        </div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="email">Email</label>
                        <input id="email" name="email" type="email" required
                            aria-invalid={Boolean(fieldErrors.email)}
                            aria-describedby={fieldErrors.email ? "email-error" : undefined} />
                        {fieldErrors.email && <p id="email-error" className="field-error">{fieldErrors.email}</p>}
                    </div>

                    <button type="submit" className="auth-button" disabled={busy}>
                        {busy ? "Creating link…" : "Create invitation link"}
                    </button>
                </form>
                {invitation && (
                    <section className="form-group" aria-labelledby="invitation-heading">
                        <h2 id="invitation-heading">Invitation link</h2>
                        <p role="status">Share this link with {invitation.email}. It expires {formatDateTime(invitation.expiresAt)}.</p>
                        <label htmlFor="invitation-link">Private setup link</label>
                        <input id="invitation-link" ref={linkInput} type="text" readOnly value={invitation.link} />
                        <button type="button" className="auth-button" onClick={copyLink}>Copy link</button>
                        {copyMessage && <p role="status">{copyMessage}</p>}
                    </section>
                )}
            </section>
        </AppLayout>
    )
}

export default RegisterSupervisor
