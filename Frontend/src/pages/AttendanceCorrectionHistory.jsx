import { useEffect, useState } from "react"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { Link } from "react-router-dom"
import { unseenAttendanceDecisions } from "../services/attendanceDecisions.js"
import { getCurrentUser } from "../services/authService.js"
import AppLayout from "../components/AppLayout.jsx"
import { formatDateTime } from "../services/dateFormat.js"
import { CorrectionDetails } from "../components/AttendanceCorrectionRequests.jsx"
import { getAttendanceCorrectionRequests, getAttendanceHistory } from "../services/attendanceService.js"
import "../styles/attendance.css"
import "../styles/attendanceManagement.css"

export default function AttendanceCorrectionHistory({ supervisor = false }) {
    const [requests, setRequests] = useState(null)
    const [error, setError] = useState("")

    const [revision, setRevision] = useState(0)
    useAutoRefresh(() => setRevision(value => value + 1))
    const userId = getCurrentUser()?.id

    useEffect(() => {
        let active = true
        const load = supervisor ? getAttendanceCorrectionRequests(true) : getAttendanceHistory()
        load.then(
            ({ requests }) => {
                if (!active) return
                setError("")
                setRequests(requests.filter((request) => request.status !== "PENDING"))
                if (!supervisor) unseenAttendanceDecisions(requests, userId, true)
            },
            (err) => { if (active) setError(err.message) }
        )
        return () => { active = false }
    }, [supervisor, userId, revision])

    return (
        <AppLayout readsDecisions={!supervisor}>
            <div className="auth-card dashboard-card attendance-history-card">
                <Link className="attendance-history-link" to={supervisor ? "/supervisor-dashboard/attendance" : "/intern-dashboard/attendance-history"}>
                    ← Back to {supervisor ? "Attendance" : "Attendance history"}
                </Link>
                <h1>Reviewed requests</h1>
                {error && <p className="error-message" role="alert">{error}</p>}
                {!requests && !error && <p role="status">Loading correction history…</p>}
                {requests?.length === 0 && <p>No reviewed requests yet.</p>}
                {requests?.map((request) => <article className="attendance-correction-form" key={request.id}>
                    {supervisor && <h2>{request.firstName} {request.lastName} ({request.email})</h2>}
                    <strong>{request.status === "APPROVED" ? "Approved" : "Rejected"}</strong>
                    {request.reviewedAt && <p>Reviewed {formatDateTime(request.reviewedAt, false)}</p>}
                    <CorrectionDetails request={request} />
                </article>)}
            </div>
        </AppLayout>
    )
}
