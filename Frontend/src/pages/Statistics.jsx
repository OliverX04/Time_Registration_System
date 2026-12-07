import { useEffect, useState } from "react"
import DateInput from "../components/DateInput.jsx"
import { formatDate } from "../services/dateFormat.js"
import AppLayout from "../components/AppLayout.jsx"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { getCurrentUser } from "../services/authService.js"
import { getInterns } from "../services/internshipService.js"
import { getProjects } from "../services/projectService.js"
import { getStatistics } from "../services/statisticsService.js"
import { formatTaskDuration } from "../services/taskDuration.js"
import "../styles/statistics.css"

const emptyFilters = { startDate: "", endDate: "", internId: "", projectId: "", taskId: "" }
const groups = { byDay: "Day", byWeek: "Week", byMonth: "Month", byProject: "Project", byTask: "Task", byIntern: "Intern" }
const columns = [
    ["attendanceDurationMs", "Attendance"],
    ["taskDurationMs", "Task time"],
    ["expectedPresenceDurationMs", "Expected attendance"],
    ["attendanceDifferenceMs", "Difference"]
]

function duration(ms, signed = false) {
    if (ms == null) return "—"
    const sign = ms < 0 ? "−" : signed && ms > 0 ? "+" : ""
    const absolute = Math.abs(ms)
    return sign + (absolute > 0 && absolute < 60000 ? "<1m" : formatTaskDuration(absolute))
}

function weekLabel(monday) {
    // The Thursday determines which year an ISO week belongs to.
    const thursday = new Date(monday + "T00:00:00Z")
    thursday.setUTCDate(thursday.getUTCDate() + 3)
    const firstDay = Date.UTC(thursday.getUTCFullYear(), 0, 1)
    return "Week " + (1 + Math.floor((thursday - firstDay) / 604800000))
}

function periodRange(value, group) {
    const startDate = group === "byMonth" ? value + "-01" : value
    const end = new Date(startDate + "T00:00:00Z")
    if (group === "byWeek") end.setUTCDate(end.getUTCDate() + 6)
    if (group === "byMonth") end.setUTCMonth(end.getUTCMonth() + 1, 0)
    return { startDate, endDate: end.toISOString().slice(0, 10) }
}

function datePresets() {
    // Use the same calendar as the statistics API, even on a device in another time zone.
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date())
    const monday = new Date(today + "T00:00:00Z")
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
    return {
        "All dates": { startDate: "", endDate: "" },
        Today: periodRange(today, "byDay"),
        "This week": periodRange(monday.toISOString().slice(0, 10), "byWeek"),
        "This month": periodRange(today.slice(0, 7), "byMonth")
    }
}

export default function Statistics() {
    const isSupervisor = getCurrentUser()?.role === "SUPERVISOR"
    const [filters, setFilters] = useState(emptyFilters)
    const [group, setGroup] = useState("byDay")
    const [interns, setInterns] = useState([])
    const [projects, setProjects] = useState([])
    const [filterError, setFilterError] = useState("")
    const [result, setResult] = useState(null)
    const [refresh, setRefresh] = useState(0)
    const retry = () => setRefresh(value => value + 1)
    useAutoRefresh(retry)

    const [dateReset, setDateReset] = useState(0)
    const [startValid, setStartValid] = useState(true)
    const [endValid, setEndValid] = useState(true)
    const datesValid = startValid && endValid
    const invalidRange = datesValid && Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate)
    const canLoad = datesValid && !invalidRange
    const current = canLoad && result?.filters === filters ? result : null
    const stats = current?.data
    const emails = new Map(interns.map(intern => [intern.id, intern.email]))

    useEffect(() => {
        if (!canLoad) return
        const controller = new AbortController()
        const timer = setTimeout(() => {
            getStatistics(filters, isSupervisor, controller.signal).then(data => {
                if (!controller.signal.aborted) setResult({ filters, data })
            }).catch(error => {
                if (controller.signal.aborted) return
                setResult(previous => ({
                    filters, error: error.message,
                    data: previous?.filters === filters ? previous.data : null
                }))
            })
        }, 180)
        return () => {
            controller.abort()
            clearTimeout(timer)
        }
    }, [filters, canLoad, isSupervisor, refresh])

    useEffect(() => {
        if (!isSupervisor) return
        let cancelled = false
        Promise.all([getInterns(), getProjects(true)]).then(([internList, projectList]) => {
            if (cancelled) return
            setInterns(internList)
            setProjects(projectList)
            setFilterError("")
        }).catch(error => {
            if (!cancelled) setFilterError(error.message)
        })
        return () => { cancelled = true }
    }, [isSupervisor, refresh])

    function change(values) {
        setFilters(previous => ({ ...previous, ...values }))
    }

    function selectDates(values) {
        // Discard any partly typed text even when the selected dates have not changed.
        setDateReset(version => version + 1)
        setStartValid(true)
        setEndValid(true)
        change(values)
    }

    function drillDown(values, nextGroup) {
        change(values)
        setGroup(nextGroup)
        document.getElementById("statistics-heading")?.focus()
    }

    return (
        <AppLayout>
            <div className="statistics-page">
                <header className="statistics-heading">
                    <h1 id="statistics-heading" tabIndex={-1}>Statistics</h1>
                    <button type="button" onClick={() => selectDates(emptyFilters)}>Clear filters</button>
                </header>
                <section aria-label="Filter statistics" className="statistics-filters">
                    <div className="statistics-presets" role="group" aria-label="Date range">
                        {Object.entries(datePresets()).map(([label, range]) => (
                            <button key={label} type="button" onClick={() => selectDates(range)}
                                aria-pressed={datesValid && filters.startDate === range.startDate && filters.endDate === range.endDate}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <div className="statistics-fields">
                        <div className="statistics-date">
                            <label htmlFor="statistics-start-date">From</label>
                            <DateInput key={dateReset} id="statistics-start-date" value={filters.startDate} showErrorOnBlur
                                onValidityChange={setStartValid} onChange={startDate => change({ startDate })} />
                        </div>
                        <div className="statistics-date">
                            <label htmlFor="statistics-end-date">To</label>
                            <DateInput key={dateReset} id="statistics-end-date" value={filters.endDate} showErrorOnBlur
                                aria-invalid={invalidRange} aria-describedby={invalidRange ? "range-error" : undefined}
                                onValidityChange={setEndValid} onChange={endDate => change({ endDate })} />
                        </div>
                        {isSupervisor && <>
                            <label>Intern
                                <select id="statistics-intern" value={filters.internId}
                                    onChange={event => change({ internId: event.target.value })}>
                                    <option value="">All Interns</option>
                                    {interns.map(intern => <option key={intern.id} value={intern.id}>{intern.firstName} {intern.lastName} ({intern.email})</option>)}
                                </select>
                            </label>
                            <label>Project
                                <select id="statistics-project" value={filters.projectId}
                                    onChange={event => change({ projectId: event.target.value, taskId: "", taskName: "" })}>
                                    <option value="">All projects</option>
                                    {projects.map(project => <option key={project.id} value={project.id}>
                                        {project.name}{project.archivedAt ? " (archived)" : ""}
                                    </option>)}
                                </select>
                            </label>
                        </>}
                    </div>
                    {!isSupervisor && filters.projectId && <button type="button"
                        onClick={() => change({ projectId: "", taskId: "" })}>Remove project filter · {filters.projectName} ×</button>}
                    {filters.taskId && <button type="button"
                        onClick={() => change({ taskId: "" })}>Remove task filter · {filters.taskName} ×</button>}
                    {invalidRange && <p id="range-error" className="statistics-error" role="alert">Choose an end date on or after the start date.</p>}
                    {filterError && <p className="statistics-error" role="alert">
                        Could not refresh the Intern and project lists. <button onClick={retry}>Try again</button>
                    </p>}
                </section>

                {canLoad && !current && <p role="status">Loading statistics…</p>}
                {current?.error && <p className="statistics-error" role="alert">
                    {stats && "Showing the last available figures. "}{current.error} <button onClick={retry}>Try again</button>
                </p>}
                {stats && <>
                    <section aria-label="Selected totals">
                        <h2>Totals</h2>
                        <dl className="statistics-summary">
                            {columns.map(([key, label]) => <div key={key}>
                                <dt>{label}</dt>
                                <dd>{duration(stats.totals[key], key === "attendanceDifferenceMs")}</dd>
                            </div>)}
                        </dl>
                        <p className="statistics-note">Only completed entries count. Difference is attendance minus expected attendance.</p>
                        {(filters.projectId || filters.taskId) && <p className="statistics-note">Project and task filters only change task time.</p>}
                    </section>
                    <section className="statistics-breakdown" aria-label="Hours breakdown">
                        <label className="statistics-group">Group by
                            <select value={group} onChange={event => setGroup(event.target.value)}>
                                {Object.entries(groups).filter(([key]) => isSupervisor || key !== "byIntern")
                                    .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                            </select>
                        </label>
                        <Breakdown key={group} stats={stats} group={group} emails={emails} onSelect={drillDown} />
                    </section>
                    <Progress progress={stats.progress} />
                </>}
            </div>
        </AppLayout>
    )
}

function Progress({ progress }) {
    return (
        <details className="statistics-progress">
            <summary>Overall internship progress</summary>
            <p className="statistics-note">Includes all dates and projects for the selected Interns. A dash means the target is unavailable.</p>
            <dl className="statistics-summary">
                <div><dt>Attendance to date</dt><dd>{duration(progress.attendanceDurationMs)}</dd></div>
                <div><dt>Expected to date</dt><dd>{duration(progress.expectedToDateDurationMs)}</dd></div>
                <div><dt>Difference</dt><dd>{duration(progress.differenceDurationMs, true)}</dd></div>
                <div><dt>100-day target</dt><dd>{duration(progress.targetDurationMs)}</dd></div>
                <div><dt>{progress.endedDate ? "Short of target" : "Remaining"}</dt><dd>{duration(progress.remainingToTargetDurationMs)}</dd></div>
                {progress.overTargetDurationMs > 0 && <div><dt>Above target</dt><dd>{duration(progress.overTargetDurationMs)}</dd></div>}
            </dl>
            {progress.endedDate && <p>Internship ended on {formatDate(progress.endedDate)}.</p>}
            {progress.targetEndDate && <p>The 100th working day is {formatDate(progress.targetEndDate)}.</p>}
        </details>
    )
}

function Breakdown({ stats, group, emails, onSelect }) {
    const [limit, setLimit] = useState(10)
    const taskOnly = group === "byProject" || group === "byTask"
    const byDate = !taskOnly && group !== "byIntern"
    const rows = byDate ? [...stats[group]].reverse() : stats[group]
    const fields = taskOnly ? [["durationMs", "Task time"]] : columns

    function describe(row) {
        if (group === "byProject") return {
            label: row.name, select: () => onSelect({ projectId: row.id, projectName: row.name, taskId: "" }, "byTask")
        }
        if (group === "byTask") return {
            label: row.title + " · " + row.projectName,
            select: () => onSelect({ taskId: row.id, taskName: row.title }, "byDay")
        }
        if (group === "byIntern") return {
            label: <>{row.firstName} {row.lastName}<small>{emails.get(row.internId)}</small></>,
            select: () => onSelect({ internId: row.internId }, "byDay")
        }
        const range = periodRange(row.date ?? row.weekStarting ?? row.month, group)
        // Drilling into a partial week or month must keep the selected date limits.
        if (stats.filters.startDate > range.startDate) range.startDate = stats.filters.startDate
        if (stats.filters.endDate && stats.filters.endDate < range.endDate) range.endDate = stats.filters.endDate
        const label = group === "byWeek"
            ? weekLabel(row.weekStarting) + " · " + formatDate(range.startDate) + " – " + formatDate(range.endDate)
            : row.month ? row.month.split("-").reverse().join("/") : formatDate(row.date)
        return { label, select: () => onSelect(range, group === "byMonth" ? "byWeek" : "byDay") }
    }

    if (!rows.length) return <p className="statistics-note">No entries for these filters.</p>
    return <>
        <table className="statistics-table">
            <thead><tr><th scope="col">{groups[group]}</th>
                {fields.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}
            </tr></thead>
            <tbody>
                {rows.slice(0, limit).map(row => {
                    const { label, select } = describe(row)
                    return <tr key={row.id ?? row.internId ?? label}>
                        <th scope="row"><button className="statistics-drilldown" onClick={select}>{label}</button></th>
                        {fields.map(([key, title]) => <td key={key}>
                            <span aria-hidden="true">{title}</span>
                            {duration(row[key], key === "attendanceDifferenceMs")}
                        </td>)}
                    </tr>
                })}
            </tbody>
        </table>
        {rows.length > 10 && <div className="statistics-row-controls">
            <span>Showing {Math.min(limit, rows.length)} of {rows.length}</span>
            {limit < rows.length && <button onClick={() => setLimit(limit + 20)}>Show more</button>}
            {limit > 10 && <button onClick={() => setLimit(10)}>Show less</button>}
        </div>}
    </>
}
