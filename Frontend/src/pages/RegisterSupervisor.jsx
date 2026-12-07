import ShareLink from "../components/ShareLink.jsx"
import AppLayout from "../components/AppLayout.jsx"
import { useState } from "react"
import { inviteSupervisor } from "../services/supervisorService.js"

function RegisterSupervisor() {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const [fieldErrors, setFieldErrors] = useState({})
    const [invitation, setInvitation] = useState(null)

    async function handleSubmit(event) {
        event.preventDefault()

        if (busy) return

        setBusy(true)
        setError("")
        setFieldErrors({})
        setInvitation(null)

        const form = event.currentTarget
        const formData = new FormData(form)

        try {
            const result = await inviteSupervisor(
                formData.get("firstName"),
                formData.get("lastName"),
                formData.get("email")
            )

            setInvitation(result)
            form.reset()
        } catch (err) {
            setError(err.message)
            setFieldErrors(err.fieldErrors ?? {})
        } finally {
            setBusy(false)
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
                        <p role="status">Share this link with {invitation.email}. It expires {new Date(invitation.expiresAt).toLocaleString()}.</p>
                        <ShareLink token={invitation.token} />
                    </section>
                )}
            </section>
        </AppLayout>
    )
}

export default RegisterSupervisor
