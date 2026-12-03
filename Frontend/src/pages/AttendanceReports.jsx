import { useEffect, useState } from "react"
import AppLayout from "../components/AppLayout.jsx"
import { loadReportSettings, previewReport, saveReportSettings } from "../services/attendanceReportService.js"
import "../styles/attendanceReports.css"

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

export default function AttendanceReports() {
    const [saved, setSaved] = useState(null)
    const [settings, setSettings] = useState(null)
    const [date, setDate] = useState("")
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")

    useEffect(() => {
        const controller = new AbortController()
        loadReportSettings(controller.signal).then(data => {
            setSaved(data)
            setSettings(data.settings)
            setDate(data.today)
        }).catch(err => {
            if (!controller.signal.aborted) setError(err.message)
        })
        return () => controller.abort()
    }, [])

    function change(fields) {
        setSettings({ ...settings, ...fields })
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

    async function save(event) {
        event.preventDefault()
        setError("")
        setNotice("")
        if (!settings.weekdays.length) {
            setError("Select at least one reporting day.")
            return
        }
        setSaving(true)
        try {
            const data = await saveReportSettings({
                ...settings,
                skips: settings.skips.map(skip => ({ ...skip, to: skip.to || skip.from }))
            })
            setSaved(data)
            setSettings(data.settings)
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
                <p>See which active Interns have no check-in by the morning cut-off.</p>
                <p className="report-notice"><strong>Preview only.</strong> The schedule is shared by all Supervisors.
                    Email delivery is not connected.</p>
                {!settings && (error ? <p role="alert" className="error-message">{error}</p>
                    : <p role="status">Loading report settings…</p>)}
                {settings && (
                    <div className="report-columns">
                        <form onSubmit={save}>
                            <h2>Report schedule</h2>
                            <fieldset disabled={saving}>
                                <label className="report-check">
                                    <input type="checkbox" checked={settings.enabled}
                                        onChange={event => change({ enabled: event.target.checked })} />
                                    Enable schedule
                                </label>
                                <label className="form-group">Check-in cut-off (Danish local time)
                                    <input type="time" required value={settings.cutoff}
                                        onChange={event => change({ cutoff: event.target.value })} />
                                </label>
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
                                <h2>Skipped dates</h2>
                                <p>Skip a holiday or a break for everyone. Leave the end date empty for one day.
                                    Reports resume on the next reporting day.</p>
                                {settings.skips.map((skip, i) => (
                                    <fieldset className="report-skip" key={i}>
                                        <legend>Break {i + 1}</legend>
                                        <div className="report-dates">
                                            <label className="form-group">From
                                                <input type="date" required value={skip.from}
                                                    onChange={event => changeSkip(i, { from: event.target.value })} />
                                            </label>
                                            <label className="form-group">Through (optional)
                                                <input type="date" min={skip.from} value={skip.to}
                                                    onChange={event => changeSkip(i, { to: event.target.value })} />
                                            </label>
                                        </div>
                                        <label className="form-group">Reason (optional)
                                            <input value={skip.reason} placeholder="Winter break"
                                                onChange={event => changeSkip(i, { reason: event.target.value })} />
                                        </label>
                                        <button type="button" className="home-retry" aria-label={`Remove break ${i + 1}`}
                                            onClick={() => change({ skips: settings.skips.filter((_, index) => index !== i) })}>
                                            Remove
                                        </button>
                                    </fieldset>
                                ))}
                                <button className="home-retry" type="button"
                                    onClick={() => change({ skips: [...settings.skips, { from: "", to: "", reason: "" }] })}>
                                    Add skipped dates
                                </button>
                                {error && <p role="alert" className="error-message">{error}</p>}
                                {notice && <p role="status" className="success-message">{notice}</p>}
                                <button className="auth-button">{saving ? "Saving…" : "Save schedule"}</button>
                            </fieldset>
                        </form>
                        <div>
                            <h2>Report preview</h2>
                            <p>{saved.settings.enabled ? "Showing the saved schedule." : "The schedule is off. You can still preview a report."}</p>
                            {saved.settings !== settings && <p><strong>Save your changes to update the preview.</strong></p>}
                            <label className="form-group">Report date
                                <input type="date" value={date} onChange={event => setDate(event.target.value)} />
                            </label>
                            {date && <ReportPreview date={date} saved={saved} />}
                            <h2>Recipients</h2>
                            <p>All enabled Supervisors are included automatically.</p>
                            <ul>{saved.recipients.map(email => <li key={email}>{email}</li>)}</ul>
                        </div>
                    </div>
                )}
            </section>
        </AppLayout>
    )
}

function ReportPreview({ date, saved }) {
    const [result, setResult] = useState(null)
    const [version, setVersion] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        previewReport(date, controller.signal).then(data => {
            setResult({ date, saved, version, data })
        }).catch(err => {
            if (!controller.signal.aborted) setResult({ date, saved, version, error: err.message })
        })
        return () => controller.abort()
    }, [date, saved, version])

    if (result?.date !== date || result.saved !== saved || result.version !== version) {
        return <p role="status">Loading preview…</p>
    }

    const report = result.data
    return (
        <section className="report-preview" aria-label="Report preview">
            {result.error ? <p role="alert">{result.error}</p> : (
                <div role="status">
                    {report.skipReason ? <p>Skipped. {report.skipReason}</p>
                        : date > saved.today ? <p>Reporting day. The cut-off is {saved.settings.cutoff}.</p>
                        : <>
                            {report.beforeCutoff && <p>The cut-off has not passed. This list may change.</p>}
                            <strong>{report.beforeCutoff ? "No check-in yet" : `No check-in by ${saved.settings.cutoff}`} ({report.missing.length})</strong>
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
