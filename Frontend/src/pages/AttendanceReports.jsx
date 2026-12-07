import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import { useEffect, useState } from "react"
import AppLayout from "../components/AppLayout.jsx"
import DateInput from "../components/DateInput.jsx"
import TimePicker from "../components/TimePicker.jsx"
import { formatDate, formatDateTime } from "../services/dateFormat.js"
import { loadReportSettings, previewReport, saveReportSettings, sendTestEmail } from "../services/attendanceReportService.js"
import "../styles/attendanceReports.css"

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

export default function AttendanceReports() {
    const [saved, setSaved] = useState(null)
    const [draft, setDraft] = useState(null)
    const settings = draft ?? saved?.settings
    const changed = Boolean(draft && JSON.stringify(draft) !== JSON.stringify(saved?.settings))
    useUnsavedChanges(changed)
    const [previewValid, setPreviewValid] = useState(true)
    const [skipKeys, setSkipKeys] = useState([])
    const [selectedDate, setSelectedDate] = useState(null)
    const date = selectedDate ?? saved?.today
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState("")
    const [loadError, setLoadError] = useState("")
    const [notice, setNotice] = useState("")

    useEffect(() => {
        if (saving) return
        let request
        async function refresh() {
            if (document.hidden) return
            request?.abort()
            const controller = new AbortController()
            request = controller
            try {
                const data = await loadReportSettings(controller.signal)
                if (controller.signal.aborted) return
                setSaved(data)
                setLoadError("")
            } catch (err) {
                if (!controller.signal.aborted) setLoadError(err.message)
            }
        }
        refresh()
        const timer = setInterval(refresh, 30000)
        document.addEventListener("visibilitychange", refresh)
        return () => {
            request?.abort()
            clearInterval(timer)
            document.removeEventListener("visibilitychange", refresh)
        }
    }, [saving])

    function change(fields) {
        setDraft({ ...settings, ...fields })
        setNotice("")
        setError("")
    }

    function toggleDay(day, checked) {
        change({ weekdays: checked
            ? [...settings.weekdays, day].sort()
            : settings.weekdays.filter(value => value !== day)
        })
    }

    function changeSkip(index, fields) {
        change({ skips: settings.skips.map((skip, i) => i === index ? { ...skip, ...fields } : skip) })
    }

    function removeSkip(index) {
        // Keep partially typed dates attached to the correct break when another is removed.
        setSkipKeys(settings.skips.map((_, i) => skipKeys[i] ?? i).filter((_, i) => i !== index))
        change({ skips: settings.skips.filter((_, i) => i !== index) })
    }

    function addSkip() {
        setSkipKeys([...settings.skips.map((_, i) => skipKeys[i] ?? i), Date.now()])
        change({ skips: [...settings.skips, { from: "", to: "", reason: "" }] })
    }

    async function save(event) {
        event.preventDefault()
        setError("")
        setNotice("")
        if (!settings.weekdays.length) {
            setError("Select at least one reporting day.")
            return
        }
        if (settings.skips.some(skip => skip.to && skip.to < skip.from)) {
            setError("A break cannot end before it starts.")
            return
        }
        setSaving(true)
        try {
            const data = await saveReportSettings({
                ...settings,
                skips: settings.skips.map(skip => ({ ...skip, to: skip.to || skip.from }))
            })
            setSaved(data)
            setDraft(null)
            setSkipKeys([])
            setNotice("Report schedule saved.")
        } catch (err) {
            setError(err.message)
        } finally {
            setSaving(false)
        }
    }

    return (
        <AppLayout>
            <section className="auth-card home-card attendance-reports">
                <h1>Attendance reports</h1>
                <p>List active Interns who have no check-in by the cut-off. Each Supervisor gets a separate email if anyone is missing.</p>
                {loadError && <p role="alert" className="error-message">Could not refresh report settings. {loadError}</p>}
                {!settings && !loadError && <p role="status">Loading report settings…</p>}
                {saved && <>
                    <DeliveryNotice delivery={saved.delivery} />
                    <details className="report-delivery">
                        <summary>{saved.delivery.configured ? "Recipients, delivery and test email" : "Recipients and delivery"}</summary>
                        <h2>Enabled Supervisors</h2>
                        <ul>{saved.recipients.map(email => <li key={email}>{email}</li>)}</ul>
                        <DeliveryStatus delivery={saved.delivery} testRecipient={saved.testRecipient} />
                    </details>
                </>}
                {settings && (
                    <div className="report-columns">
                        <form onSubmit={save} onInvalidCapture={event => {
                            const section = event.target.closest("details")
                            if (section) section.open = true
                        }}>
                            <h2>Report schedule</h2>
                            <fieldset disabled={saving}>
                                <label className="report-check">
                                    <input type="checkbox" checked={settings.enabled}
                                        onChange={event => change({ enabled: event.target.checked })} />
                                    Enable reports for all Supervisors
                                </label>
                                <div className="form-group">
                                    <span>Check-in cut-off (Danish local time)</span>
                                    <TimePicker label="Check-in cut-off (Danish local time)" required value={settings.cutoff}
                                        onChange={cutoff => change({ cutoff })} />
                                </div>
                                <p>Each Supervisor gets at most one scheduled report per day.
                                    Changing the cut-off will not resend a report already sent today.</p>
                                <fieldset>
                                    <legend>Reporting days</legend>
                                    <div className="report-days">
                                        {weekdays.map((day, i) => (
                                            <label className="report-check" key={day}>
                                                <input type="checkbox" checked={settings.weekdays.includes(i + 1)}
                                                    onChange={event => toggleDay(i + 1, event.target.checked)} />
                                                {day}
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <details className="report-skips">
                                    <summary>Holidays and breaks ({settings.skips.length})</summary>
                                    <p>Skip a holiday or a break for everyone. Leave the end date empty for one day.
                                        Reports resume on the next reporting day.</p>
                                    {settings.skips.map((skip, i) => (
                                        <fieldset className="report-skip" key={skipKeys[i] ?? i}>
                                            <legend>Break {i + 1}</legend>
                                            <div className="report-dates">
                                                <BreakDate id={`report-skip-from-${i}`} label="From" required value={skip.from}
                                                    onChange={from => changeSkip(i, { from })} />
                                                <BreakDate id={`report-skip-to-${i}`} label="Through (optional)" value={skip.to}
                                                    onChange={to => changeSkip(i, { to })} />
                                            </div>
                                            <label className="form-group">Reason (optional)
                                                <input value={skip.reason} placeholder="Winter break"
                                                    onChange={event => changeSkip(i, { reason: event.target.value })} />
                                            </label>
                                            <button type="button" className="home-retry" aria-label={`Remove break ${i + 1}`}
                                                onClick={() => removeSkip(i)}>
                                                Remove
                                            </button>
                                        </fieldset>
                                    ))}
                                    <button className="home-retry" type="button"
                                        onClick={addSkip}>
                                        Add skipped dates
                                    </button>
                                </details>
                                {error && <p role="alert" className="error-message">{error}</p>}
                                {notice && <p role="status" className="success-message">{notice}</p>}
                                {changed && draft?.enabled && saved.delivery.configured && (
                                    <p>If today’s cut-off has passed, saving may send today’s report immediately.</p>
                                )}
                                <button className="auth-button" disabled={!changed}>{saving ? "Saving…" : "Save schedule"}</button>
                            </fieldset>
                        </form>
                        <div>
                            <h2>Report preview</h2>
                            {!saved.settings.enabled && <p>The schedule is off. You can still preview a report.</p>}
                            {changed && <p><strong>Save your changes to update the preview.</strong></p>}
                            <div className="form-group">
                                <label htmlFor="report-preview-date">Report date</label>
                                <DateInput id="report-preview-date" value={date ?? ""} showErrorOnBlur
                                    onValidityChange={setPreviewValid} onChange={setSelectedDate} />
                            </div>
                            {previewValid && date && <ReportPreview date={date} saved={saved} />}
                        </div>
                    </div>
                )}
            </section>
        </AppLayout>
    )
}

function BreakDate({ id, label, ...props }) {
    const [valid, setValid] = useState(true)
    useUnsavedChanges(!valid)
    return (
        <div className="form-group">
            <label htmlFor={id}>{label}</label>
            <DateInput id={id} showErrorOnBlur onValidityChange={setValid} {...props} />
        </div>
    )
}

function DeliveryNotice({ delivery }) {
    if (delivery.mode === "off") {
        return <p className="report-notice">Email is off on the server. You can save a schedule and preview reports.</p>
    }
    if (!delivery.configured) {
        return <p className="report-notice">Email setup is incomplete. Check the mail settings on the server before sending.</p>
    }
    return delivery.mode === "mailpit"
        ? <p className="report-notice"><strong>Local testing.</strong> Mailpit collects all messages on the server PC. Nothing goes to external inboxes.</p>
        : <p className="report-notice"><strong>External email.</strong> Reports go to the Supervisors’ email addresses.</p>
}

function DeliveryStatus({ delivery, testRecipient }) {
    const [sending, setSending] = useState(false)
    const [message, setMessage] = useState("")
    const [error, setError] = useState("")
    const run = delivery.lastRun

    async function testEmail() {
        setSending(true)
        setMessage("")
        setError("")
        try {
            const result = await sendTestEmail()
            setMessage(result.message)
        } catch (err) {
            setError(err.message)
        } finally {
            setSending(false)
        }
    }

    return (
        <section aria-label="Email delivery">
            <h2>Last scheduled report</h2>
            {!run ? <p>No scheduled email attempts yet.</p> : (
                <div role="status">
                    <p>{formatDateTime(run.attemptedAt)}</p>
                    <p>{run.sent} accepted by the mail server · {run.failed} failed · {run.pending} unconfirmed</p>
                </div>
            )}
            {delivery.configured && <>
                <h2>Test email</h2>
                <p className="report-test-recipient">
                    {delivery.mode === "mailpit"
                        ? <>Mailpit will capture a message addressed to <strong>{testRecipient}</strong> locally.</>
                        : <>The test goes only to <strong>{testRecipient}</strong>.</>}
                    {" "}It contains no attendance data.
                </p>
                <button type="button" className="home-retry" onClick={testEmail} disabled={sending}>
                    {sending ? "Sending…" : "Send test email"}
                </button>
                {message && <p role="status" className="success-message">{message}</p>}
                {error && <p role="alert" className="error-message">{error}</p>}
            </>}
        </section>
    )
}

function ReportPreview({ date, saved }) {
    const [result, setResult] = useState(null)
    const [version, setVersion] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        previewReport(date, controller.signal).then(data => {
            if (!controller.signal.aborted) setResult({ date, saved, version, data })
        }).catch(err => {
            if (!controller.signal.aborted) setResult({ date, saved, version, error: err.message })
        })
        return () => controller.abort()
    }, [date, saved, version])

    if (result?.date !== date || result.version !== version) {
        return <p role="status">Loading preview…</p>
    }

    const report = result.data
    return (
        <section className="report-preview" aria-label="Report preview">
            <strong>{formatDate(date)}</strong>
            {result.error ? <p role="alert">{result.error}</p> : (
                <div role="status">
                    {report.skipReason ? <p>Skipped. {report.skipReason}</p>
                        : date > result.saved.today ? <p>Reporting day. The cut-off is {result.saved.settings.cutoff}.</p>
                        : <>
                            {report.beforeCutoff && <p>The cut-off has not passed. This list may change.</p>}
                            <strong>{report.beforeCutoff ? "No check-in yet" : `No check-in by ${result.saved.settings.cutoff}`} ({report.missing.length})</strong>
                            {!report.missing.length && <p>No missing check-ins. No report is needed.</p>}
                            {report.missing.length > 0 && (
                                <ul>{report.missing.map((intern, i) => (
                                    <li key={i}>{intern.firstName} {intern.lastName}</li>
                                ))}</ul>
                            )}
                        </>}
                </div>
            )}
            <button className="home-retry" type="button" onClick={() => setVersion(version + 1)}>Refresh preview</button>
        </section>
    )
}
