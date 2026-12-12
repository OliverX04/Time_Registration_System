import { useState } from "react"
import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import { saveWeeklyBackupEmail } from "../services/databaseBackupService.js"
import BackupScheduleFields from "./BackupScheduleFields.jsx"

export default function BackupEmail({ initial, busy }) {
    const [page, setPage] = useState(initial)
    const [draft, setDraft] = useState(initial.settings)
    const [saving, setSaving] = useState(false)
    const [notice, setNotice] = useState("")
    const [error, setError] = useState("")
    const changed = JSON.stringify(draft) !== JSON.stringify(page.settings)
    useUnsavedChanges(changed)

    function update(field, value) {
        setDraft(current => ({ ...current, [field]: value }))
        setNotice("")
        setError("")
    }

    async function save(event) {
        event.preventDefault()
        if (saving || busy) return
        setSaving(true)
        setError("")
        try {
            const result = await saveWeeklyBackupEmail(draft)
            setPage(result)
            setDraft(result.settings)
            setNotice(result.settings.enabled ? "Backup email settings saved." : "Settings saved. Backup email is off.")
        } catch (error) {
            setError(error.message)
        } finally {
            setSaving(false)
        }
    }

    const last = page.lastRun
    return (
        <form onSubmit={save} className="backup-email">
            <fieldset aria-labelledby="backup-email-title" disabled={busy || saving}>
                <label className="backup-check">
                    <input type="checkbox" checked={draft.enabled}
                        onChange={event => update("enabled", event.target.checked)} />
                    Send backup emails
                </label>
                <BackupScheduleFields id="email-backup" label="Backup email" schedule={draft.schedule}
                    disabled={busy || saving}
                    onChange={(field, value) => update("schedule", { ...draft.schedule, [field]: value })} />
                <p>Each selected address receives the full SQLite database, including account and attendance records.</p>
                <fieldset>
                    <legend>Supervisor recipients</legend>
                    {page.supervisors.map(({ id, email }) => (
                        <label className="backup-check" key={id}>
                            <input type="checkbox" checked={draft.supervisorIds.includes(id)}
                                onChange={event => update("supervisorIds", event.target.checked
                                    ? page.supervisors.filter(row => row.id === id || draft.supervisorIds.includes(row.id)).map(row => row.id)
                                    : draft.supervisorIds.filter(selected => selected !== id))} />
                            {email}
                        </label>
                    ))}
                </fieldset>
                <div className="form-group">
                    <label htmlFor="extra-backup-email">Additional recipient (optional)</label>
                    <input id="extra-backup-email" type="email" maxLength={254} value={draft.extraEmail}
                        onChange={event => update("extraEmail", event.target.value)} />
                </div>
                {!page.configured && <p>Configure email on the server to deliver backups.</p>}
                {page.mode === "mailpit" && <p>Mailpit captures backup emails on this PC.</p>}
                {last && <p>Scheduled for {last.date} · {last.sent} accepted by mail server · {last.failed} failed · {last.pending} unconfirmed</p>}
                {error && <p className="error-message" role="alert">{error}</p>}
                {notice && <p className="success-message" role="status">{notice}</p>}
                <button type="submit" className="auth-button" disabled={!changed}>
                    {saving ? "Saving…" : "Save email settings"}
                </button>
            </fieldset>
        </form>
    )
}
