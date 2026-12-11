import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout.jsx"
import { formatDate } from "../services/dateFormat.js"
import AttendanceRequestForm from "../components/AttendanceRequestForm.jsx"
import { getAttendanceHistory } from "../services/attendanceService.js"
import "../styles/attendance.css"
import "../styles/attendanceManagement.css"

const historyPath = "/intern-dashboard/attendance-history"

export default function AttendanceCorrectionRequest() {
    const [history, setHistory] = useState(null)
    const [error, setError] = useState("")
    const [requestType, setRequestType] = useState("existing")
    const [selection, setSelection] = useState("")
    const [busy, setBusy] = useState(false)
    const [dirty, setDirty] = useState(false)
    const clearDraft = useUnsavedChanges(dirty)
    const navigate = useNavigate()

    function canSwitch() {
        if (dirty && !window.confirm("Discard the changes to this correction?")) return false
        setDirty(false)
        return true
    }

    useEffect(() => {
        let active = true
        getAttendanceHistory().then(
            (result) => {
                if (!active) return
                setHistory(result)
                if (!result.sessions.length) setRequestType("missing")
            },
            (err) => { if (active) setError(err.message) }
        )
        return () => { active = false }
    }, [])

    const pendingIds = new Set(history?.requests.filter((request) => request.status === "PENDING")
        .map((request) => request.sessionId))
    const sessionsByDay = new Map()
    for (const session of history?.sessions ?? []) {
        const day = formatDate(session.checkedInAt)
        if (!sessionsByDay.has(day)) sessionsByDay.set(day, [])
        sessionsByDay.get(day).push(session)
    }
    const session = history?.sessions.find((item) => item.id === selection)

    return (
        <AppLayout>
            <div className="auth-card dashboard-card attendance-history-card">
                <Link className="attendance-history-link" to={historyPath}>← Back to Attendance history</Link>
                <h1>Request correction</h1>
                {error && <p className="error-message" role="alert">{error}</p>}
                {!history && !error && <p role="status">Loading attendance…</p>}
                {history?.internships.length === 0 && <p>You need an internship before you can request a correction.</p>}
                {history?.internships.length > 0 && (
                    <label className="form-group">
                        What would you like to do?
                        <select value={requestType} disabled={busy} onChange={(event) => {
                            if (!canSwitch()) return
                            setRequestType(event.target.value)
                            setSelection("")
                        }}>
                            <option value="existing" disabled={!sessionsByDay.size}>Correct an existing entry</option>
                            <option value="missing">Report missing attendance</option>
                        </select>
                    </label>
                )}
                {requestType === "existing" && history?.internships.length > 0 && (
                    <label className="form-group">
                        Attendance entry
                        <select value={selection} disabled={busy || sessionsByDay.size === 0}
                            onChange={(event) => { if (canSwitch()) setSelection(event.target.value) }}>
                            <option value="">{sessionsByDay.size ? "Choose a day and time" : "No attendance entries yet"}</option>
                            {[...sessionsByDay].map(([day, sessions]) => <optgroup key={day} label={day}>
                                {sessions.map((item) => <option key={item.id} value={item.id} disabled={pendingIds.has(item.id)}>
                                    {formatTime(item.checkedInAt)} – {item.checkedOutAt ? formatTime(item.checkedOutAt) : "In progress"}
                                    {pendingIds.has(item.id) ? " (request pending)" : ""}
                                </option>)}
                            </optgroup>)}
                        </select>
                    </label>
                )}
                {(requestType === "missing" || session) && (
                    <AttendanceRequestForm key={session?.id ?? requestType} session={session} internships={history.internships}
                        busy={busy} setBusy={setBusy} onEdit={() => setDirty(true)}
                        onCancel={() => navigate(historyPath)}
                        onSubmitted={() => {
                            clearDraft()
                            navigate(historyPath, { replace: true, state: { correctionSubmitted: true } })
                        }} />
                )}
            </div>
        </AppLayout>
    )
}

function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
}
