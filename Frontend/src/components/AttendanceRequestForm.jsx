import { useEffect, useRef, useState } from "react"
import { submitAttendanceCorrection } from "../services/attendanceService.js"
import CorrectionTimes from "./CorrectionTimes.jsx"
import { readCorrectionTime } from "../services/correctionTimes.js"
import { formatDate } from "../services/dateFormat.js"

export default function AttendanceRequestForm({ session, internships, busy, setBusy, onEdit, onCancel, onSubmitted }) {
    const [error, setError] = useState("")
    const isMounted = useRef(false)

    useEffect(() => {
        isMounted.current = true
        return () => { isMounted.current = false }
    }, [])

    async function submit(event) {
        event.preventDefault()
        if (busy) return
        const data = new FormData(event.currentTarget)
        setError("")
        setBusy(true)
        try {
            await submitAttendanceCorrection({
                internshipId: session?.internshipId ?? data.get("internshipId"),
                sessionId: session?.id,
                expectedCheckedInAt: session?.checkedInAt,
                expectedCheckedOutAt: session?.checkedOutAt,
                checkedInAt: readCorrectionTime(data, "start", session?.checkedInAt),
                checkedOutAt: readCorrectionTime(data, "end", session?.checkedOutAt),
                reason: data.get("reason")
            })
        } catch (err) {
            if (!isMounted.current) return
            setError(Object.values(err.fieldErrors ?? {}).join(" ") || err.message)
            setBusy(false)
            return
        }
        if (isMounted.current) onSubmitted()
    }

    return (
        <form className="attendance-correction-form" onSubmit={submit} onChange={onEdit}>
            <p>Times use your local time zone.</p>
            {!session && <label className="form-group">
                Internship
                <select name="internshipId" required disabled={busy}>
                    {internships.map((item) => <option key={item.id} value={item.id}>
                        {formatDate(item.startedAt)} – {item.endedAt ? formatDate(item.endedAt) : "Active"}
                    </option>)}
                </select>
            </label>}
            <CorrectionTimes start={session?.checkedInAt} end={session?.checkedOutAt}
                startLabel="Proposed check-in" endLabel="Proposed check-out" disabled={busy} />
            <label className="form-group">
                Reason
                <textarea name="reason" maxLength={1000} required disabled={busy} />
            </label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <div className="attendance-form-actions">
                <button className="attendance-action attendance-action-primary" disabled={busy}>
                    {busy ? "Submitting…" : "Submit request"}
                </button>
                <button className="attendance-action" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
            </div>
        </form>
    )
}
