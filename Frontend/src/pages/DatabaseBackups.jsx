import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout.jsx"
import TimePicker from "../components/TimePicker.jsx"
import WeeklyBackupEmail from "../components/WeeklyBackupEmail.jsx"
import { formatDateTime } from "../services/dateFormat.js"
import { getToken, logoutUser } from "../services/authService.js"
import { createDatabaseBackup, deleteDatabaseBackup, loadDatabaseBackups, restoreDatabaseBackup, saveBackupSchedule, uploadDatabaseFile } from "../services/databaseBackupService.js"
import "../styles/databaseBackups.css"

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const backupTypes = { daily: "Daily backup", weekly: "Weekly backup", manual: "Manual backup", "before-restore": "Before restore" }

function backupLabel(backup) {
    return `${formatDateTime(backup.createdAt)} (${backupTypes[backup.type]})`
}

export default function DatabaseBackups() {
    const [backups, setBackups] = useState([])
    const [selectedId, setSelectedId] = useState("")
    const [loading, setLoading] = useState(true)
    const [restoring, setRestoring] = useState("")
    const [databaseFile, setDatabaseFile] = useState(null)
    const [uploadError, setUploadError] = useState("")
    const [creatingBackup, setCreatingBackup] = useState(false)
    const [backupNotice, setBackupNotice] = useState("")
    const [deletingId, setDeletingId] = useState("")
    const [deleteNotice, setDeleteNotice] = useState("")
    const [error, setError] = useState("")
    const [schedule, setSchedule] = useState(null)
    const [weeklyEmail, setWeeklyEmail] = useState(null)
    const [savedSchedule, setSavedSchedule] = useState(null)
    const changed = JSON.stringify(schedule) !== JSON.stringify(savedSchedule)
    useUnsavedChanges(changed)
    const [savingSchedule, setSavingSchedule] = useState(false)
    const [scheduleError, setScheduleError] = useState("")
    const [scheduleNotice, setScheduleNotice] = useState("")
    const navigate = useNavigate()
    const selected = backups.find(backup => backup.id === selectedId)
    const busy = restoring || savingSchedule || creatingBackup || Boolean(deletingId)

    useEffect(() => {
        const controller = new AbortController()
        loadDatabaseBackups(controller.signal)
            .then(data => {
                setBackups(data.backups)
                setSchedule(data.schedule)
                setSavedSchedule(data.schedule)
                setWeeklyEmail(data.weeklyEmail)
            })
            .catch(error => {
                if (!controller.signal.aborted) setError(error.message)
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false)
            })
        return () => controller.abort()
    }, [])

    function updateSchedule(field, value) {
        setSchedule(current => ({ ...current, [field]: value }))
        setScheduleNotice("")
        setScheduleError("")
    }

    async function handleBackupNow() {
        if (busy) return
        setCreatingBackup(true)
        setBackupNotice("")
        setDeleteNotice("")
        setError("")
        try {
            const backup = await createDatabaseBackup()
            setBackups(current => [backup, ...current])
            setBackupNotice("Backup created.")
        } catch (error) {
            setError(error.message)
        } finally {
            setCreatingBackup(false)
        }
    }

    async function handleSchedule(event) {
        event.preventDefault()
        if (busy) return
        setSavingSchedule(true)
        setScheduleNotice("")
        setScheduleError("")
        try {
            const saved = await saveBackupSchedule(schedule)
            setSchedule(saved)
            setSavedSchedule(saved)
            setScheduleNotice("Backup schedule saved.")
        } catch (error) {
            setScheduleError(error.message)
        } finally {
            setSavingSchedule(false)
        }
    }

    async function handleRestore(event) {
        event.preventDefault()
        if (!selected || busy) return
        if (!window.confirm(`Restore ${backupLabel(selected)}? Changes made after this backup will be rolled back. Everyone will need to sign in again.`)) return

        await replaceDatabase("backup", () => restoreDatabaseBackup(selectedId), setError)
    }

    async function handleLoadDatabase(event) {
        event.preventDefault()
        if (!databaseFile || busy) return
        if (databaseFile.size > 32 * 1024 * 1024) {
            setUploadError("Choose a database file of 32 MB or less.")
            return
        }
        if (!window.confirm(`Load ${databaseFile.name}? This will replace the current database, including accounts. A Before restore backup will be saved. Everyone will need to sign in with credentials from the loaded database.`)) return

        await replaceDatabase("file", () => uploadDatabaseFile(databaseFile), setUploadError)
    }

    async function replaceDatabase(source, sendRequest, setRequestError) {
        const token = getToken()
        setRequestError("")
        setRestoring(source)
        try {
            await sendRequest()
            if (getToken() === token) logoutUser()
            navigate("/login", { replace: true, state: { databaseRestored: source } })
        } catch (error) {
            setRequestError(error.message)
        } finally {
            setRestoring("")
        }
    }

    async function handleDelete(backup) {
        if (busy || !window.confirm(`Permanently delete ${backupLabel(backup)}?`)) return
        setDeletingId(backup.id)
        setError("")
        setDeleteNotice("")
        try {
            await deleteDatabaseBackup(backup.id)
            setBackups(current => current.filter(item => item.id !== backup.id))
            setSelectedId(current => current === backup.id ? "" : current)
            setDeleteNotice("Backup deleted.")
        } catch (error) {
            setError(error.message)
        } finally {
            setDeletingId("")
        }
    }

    return (
        <AppLayout>
            <section className="auth-card dashboard-card">
                <h1>Database backups</h1>
                <button type="button" className="auth-button" disabled={busy || loading}
                    onClick={handleBackupNow}>
                    {creatingBackup ? "Creating backup…" : "Back up now"}
                </button>
                {backupNotice && <p className="success-message" role="status">{backupNotice}</p>}
                {loading && <p role="status">Loading backups…</p>}
                {error && <p className="error-message" role="alert">{error}</p>}
                {schedule && (
                    <form onSubmit={handleSchedule}>
                        <h2>Backup schedule</h2>
                        <div className="form-group">
                            <label htmlFor="backup-frequency">Frequency</label>
                            <select id="backup-frequency" value={schedule.frequency} disabled={busy}
                                onChange={event => updateSchedule("frequency", event.target.value)}>
                                <option value="daily">Daily</option>
                                <option value="weekly">Weekly</option>
                            </select>
                        </div>
                        {schedule.frequency === "weekly" && (
                            <div className="form-group">
                                <label htmlFor="backup-weekday">Day of the week</label>
                                <select id="backup-weekday" value={schedule.weekday} disabled={busy}
                                    onChange={event => updateSchedule("weekday", Number(event.target.value))}>
                                    {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
                                </select>
                            </div>
                        )}
                        <div className="form-group">
                            <span>Time ({schedule.timeZone})</span>
                            <TimePicker label={`Backup time (${schedule.timeZone})`} value={schedule.time} required
                                disabled={busy}
                                onChange={(value) => updateSchedule("time", value)} />
                        </div>
                        {scheduleError && <p className="error-message" role="alert">{scheduleError}</p>}
                        {scheduleNotice && <p className="success-message" role="status">{scheduleNotice}</p>}
                        <button type="submit" className="auth-button" disabled={busy || !changed}>
                            {savingSchedule ? "Saving…" : "Save schedule"}
                        </button>
                    </form>
                )}
                {weeklyEmail && <WeeklyBackupEmail initial={weeklyEmail} busy={Boolean(busy)} />}
                {!loading && !error && backups.length === 0 && <p>No backups available yet.</p>}
                {backups.length > 0 && (
                    <form onSubmit={handleRestore}>
                        <h2>Restore</h2>
                        <details className="backup-picker">
                            <summary>{selected ? backupLabel(selected) : "Select a restore point"}</summary>
                            <ul className="backup-list">
                                {backups.map(backup => (
                                    <li key={backup.id}>
                                        <label>
                                            <input type="radio" name="restore-point" value={backup.id}
                                                checked={selectedId === backup.id} disabled={busy}
                                                onChange={() => setSelectedId(backup.id)} />
                                            {backupLabel(backup)}
                                        </label>
                                        <button type="button" className="backup-delete" disabled={busy}
                                            aria-label={`Delete backup from ${backupLabel(backup)}`}
                                            title="Delete backup" onClick={() => handleDelete(backup)}>
                                            <span aria-hidden="true">🗑︎</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </details>
                        <button type="submit" className="auth-button" disabled={!selected || busy}>
                            {restoring === "backup" ? "Restoring…" : "Restore database"}
                        </button>
                    </form>
                )}
                {deleteNotice && <p className="success-message" role="status">{deleteNotice}</p>}
                <form onSubmit={handleLoadDatabase}>
                    <h2>Load database</h2>
                    <div className="form-group">
                        <label htmlFor="database-file">SQLite database file</label>
                        <input id="database-file" type="file" accept=".sqlite,.sqlite3,.db" disabled={busy}
                            onChange={event => {
                                setDatabaseFile(event.target.files[0] ?? null)
                                setUploadError("")
                            }} />
                    </div>
                    {uploadError && <p className="error-message" role="alert">{uploadError}</p>}
                    <button type="submit" className="auth-button" disabled={!databaseFile || busy}>
                        {restoring === "file" ? "Loading database…" : "Load database"}
                    </button>
                </form>
            </section>
        </AppLayout>
    )
}
