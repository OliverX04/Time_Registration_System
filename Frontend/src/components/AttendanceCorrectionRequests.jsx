import { formatDateTime } from "../services/dateFormat.js"
import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { supervisorCountsChanged } from "../services/internshipService.js"
import { getAttendanceCorrectionRequests, reviewAttendanceCorrection } from "../services/attendanceService.js"

export function CorrectionDetails({ request }) {
    const timestamp = (value) => value ? formatDateTime(value, false) : "Open"
    return (
        <>
            <p>{request.sessionId
                ? `Original: ${timestamp(request.originalIn)} – ${timestamp(request.originalOut)}`
                : "Missing attendance record"}</p>
            <p>Proposed: {timestamp(request.proposedIn)} – {timestamp(request.proposedOut)}</p>
            <p>Intern’s reason: {request.reason}</p>
            {request.rejectionReason && <p><strong>Supervisor’s reason:</strong> {request.rejectionReason}</p>}
        </>
    )
}

export default function AttendanceCorrectionRequests({ onApproved, disabled, busy, setBusy }) {
    const [requests, setRequests] = useState(null)
    const [error, setError] = useState("")
    const [loadError, setLoadError] = useState("")
    const [version, setVersion] = useState(0)
    const [receipt, setReceipt] = useState("")
    const [rejecting, setRejecting] = useState(null)
    const [reason, setReason] = useState("")
    const feedback = useRef(null)
    const returnTo = useRef(null)
    useUnsavedChanges(Boolean(reason.trim()))
    useAutoRefresh(() => setVersion((current) => current + 1), !busy && !rejecting)

    useEffect(() => {
        if (!rejecting && returnTo.current) {
            document.getElementById(returnTo.current)?.focus()
            returnTo.current = null
        }
    }, [rejecting])

    useEffect(() => {
        if (receipt || error) feedback.current?.focus()
    }, [receipt, error])

    function cancelRejection() {
        setRejecting(null)
        setReason("")
        setError("")
        returnTo.current = "reject-" + rejecting
    }

    useEffect(() => {
        if (busy || rejecting) return
        let active = true
        getAttendanceCorrectionRequests().then(
            ({ requests }) => {
                if (active) {
                    setRequests(requests)
                    setLoadError("")
                }
            },
            (err) => { if (active) setLoadError(err.message) }
        )
        return () => { active = false }
    }, [version, busy, rejecting])

    async function review(request, decision) {
        if (busy || disabled) return
        setBusy(true)
        setReceipt("")
        setError("")
        try {
            await reviewAttendanceCorrection(request.id, decision, decision === "REJECTED" ? reason.trim() : "")
            setRejecting(null)
            setReason("")
            const name = request.firstName + " " + request.lastName
            setReceipt(decision === "APPROVED"
                ? `Approved the correction for ${name}. Attendance was updated.`
                : `Rejected the request for ${name}. Attendance was unchanged.`)
            setRequests((current) => current.filter((item) => item.id !== request.id))
            window.dispatchEvent(new Event(supervisorCountsChanged))
            if (decision === "APPROVED") onApproved(request.internId)
        } catch (err) {
            if (err.status === 404 || err.status === 409) {
                setRejecting(null)
                setReason("")
            }
            setError(err.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <section className="attendance-request-queue" aria-labelledby="attendance-request-queue-title">
            <div className="attendance-request-queue-heading">
                <h2 id="attendance-request-queue-title">Attendance correction requests</h2>
                <div className="attendance-request-queue-actions">
                    <Link className="attendance-history-link" to="corrections">View reviewed requests</Link>
                    <button className="attendance-action attendance-queue-reload" type="button"
                        aria-label="Refresh requests" title="Refresh requests" disabled={busy || Boolean(rejecting) || (!requests && !loadError)}
                        onClick={() => {
                            setReceipt("")
                            setRequests(null)
                            setError("")
                            setLoadError("")
                            setVersion((current) => current + 1)
                            window.dispatchEvent(new Event(supervisorCountsChanged))
                        }}>
                        <span aria-hidden="true">↻</span>
                    </button>
                </div>
            </div>
            {receipt && <p ref={feedback} tabIndex={-1} className="success-message" role="status">{receipt}</p>}
            {error && <p ref={feedback} tabIndex={-1} className="error-message" role="alert">{error}</p>}
            {loadError && <p className="error-message" role="alert">{loadError}</p>}
            {!requests && !loadError && <p className="attendance-muted" role="status">Loading requests…</p>}
            {requests?.length === 0 && <p className="attendance-muted">No pending requests.</p>}
            {requests?.map((request) => (
                <article className="attendance-correction-form" key={request.id}>
                    <h3>{request.firstName} {request.lastName} ({request.email})</h3>
                    <CorrectionDetails request={request} />
                    {rejecting === request.id ? (
                        <form onSubmit={event => { event.preventDefault(); review(request, "REJECTED") }}>
                            <div className="form-group">
                                <label htmlFor="rejection-reason">Reason shown to the Intern (optional)</label>
                                <textarea id="rejection-reason" rows="2" maxLength={300} autoFocus
                                    value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
                            </div>
                            <div className="attendance-form-actions">
                                <button className="attendance-action" type="button" disabled={busy}
                                    onClick={cancelRejection}>Cancel</button>
                                <button className="attendance-action" type="submit" disabled={busy || disabled}>
                                    Confirm rejection
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="attendance-form-actions">
                            <button className="attendance-action attendance-action-primary" type="button"
                                disabled={busy || disabled || Boolean(rejecting)} onClick={() => review(request, "APPROVED")}>Approve</button>
                            <button className="attendance-action" type="button" id={"reject-" + request.id}
                                disabled={busy || disabled || Boolean(rejecting)} onClick={() => {
                                    setReceipt("")
                                    setError("")
                                    setRejecting(request.id)
                                }}>Reject</button>
                        </div>
                    )}
                </article>
            ))}
        </section>
    )
}
