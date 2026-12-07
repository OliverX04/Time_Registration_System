import { useEffect, useState } from "react"
import AppLayout from "../components/AppLayout.jsx"
import DateInput from "../components/DateInput.jsx"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { getCurrentUser } from "../services/authService.js"
import { getInterns } from "../services/internshipService.js"
import { getProjects } from "../services/projectService.js"
import { getStatistics } from "../services/statisticsService.js"
import { formatDate } from "../services/dateFormat.js"
import "../styles/statistics.css"

const emptyFilters = { startDate: "", endDate: "", internId: "", projectId: "", taskId: "" }

function dateRangeIsReversed({ startDate, endDate }) {
    return Boolean(startDate && endDate && startDate > endDate)
}

function Statistics() {
    const user = getCurrentUser()
    const isSupervisor = user?.role === "SUPERVISOR"
    const [view, setView] = useState("intern")
    const [period, setPeriod] = useState("day")
    const [filters, setFilters] = useState(emptyFilters)
    const [interns, setInterns] = useState([])
    const [projects, setProjects] = useState([])
    const [result, setResult] = useState(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState("")
    const [filterError, setFilterError] = useState("")
    const [filterAttempt, setFilterAttempt] = useState(0)
    const [dateReset, setDateReset] = useState(0)
    const [request, setRequest] = useState({ filters: emptyFilters, background: false })
    const appliedFilters = request.filters
    useAutoRefresh(() => setRequest((current) => ({ ...current, background: true })), !isLoading)
    const [startValid, setStartValid] = useState(true)
    const [endValid, setEndValid] = useState(true)
    const invalidDateRange = startValid && endValid && dateRangeIsReversed(filters)
    const statistics = startValid && endValid && !invalidDateRange ? result : null
    const hasAppliedDateRange = Boolean(statistics?.filters.startDate || statistics?.filters.endDate)

    function loadStatistics(selectedFilters) {
        setFilters(selectedFilters)
        if (dateRangeIsReversed(selectedFilters)) return

        setIsLoading(true)
        setError("")
        setRequest({ filters: selectedFilters, background: false })
    }

    useEffect(() => {
        const controller = new AbortController()
        getStatistics(request.filters, isSupervisor, controller.signal).then((result) => {
            if (controller.signal.aborted) return
            setResult(result)
            setError("")
        }).catch((loadError) => {
            if (controller.signal.aborted) return
            setError(request.background ? `Could not refresh statistics. ${loadError.message}` : loadError.message)
            if (!request.background) setResult(null)
        }).finally(() => {
            if (!controller.signal.aborted && !request.background) setIsLoading(false)
        })
        return () => controller.abort()
    }, [request, isSupervisor])

    useEffect(() => {
        if (!isSupervisor) return
        let cancelled = false
        Promise.all([getInterns(), getProjects(true)]).then(([internList, projectList]) => {
            if (cancelled) return
            setInterns(internList)
            setProjects(projectList)
            setFilterError("")
        }).catch((loadError) => {
            if (!cancelled) setFilterError(loadError.message)
        })
        return () => { cancelled = true }
    }, [isSupervisor, filterAttempt])

    function updateFilter(name, value) {
        loadStatistics({
            ...filters,
            taskId: name === "projectId" ? "" : filters.taskId,
            [name]: value
        })
    }

    function drillDown(changes) {
        const selectedFilters = { ...appliedFilters, ...changes }
        setDateReset((current) => current + 1)
        loadStatistics(selectedFilters)
        window.scrollTo({ top: 0, behavior: "smooth" })
    }

    function clearFilters() {
        setStartValid(true)
        setEndValid(true)
        setDateReset((current) => current + 1)
        loadStatistics(emptyFilters)
    }

    return (
        <AppLayout>
            <div className="statistics-page">
                <header className="statistics-heading">
                    <h1>Statistics</h1>
                </header>

                <div className="statistics-switches" role="group" aria-label="Statistics view">
                    {["intern", "project"].map((value) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{value === "intern" ? (isSupervisor ? "By Intern" : "My hours") : "By project"}</button>)}
                </div>
                <div className="statistics-filters" role="group" aria-label="Statistics filters">
                    <div className="statistics-filter-field">
                        <label htmlFor="statistics-start-date">From</label>
                        <DateInput key={dateReset} id="statistics-start-date" value={filters.startDate} showErrorOnBlur
                            onValidityChange={setStartValid}
                            aria-invalid={invalidDateRange || undefined}
                            aria-describedby={invalidDateRange ? "statistics-date-range-error" : undefined}
                            onChange={(value) => updateFilter("startDate", value)} />
                    </div>
                    <div className="statistics-filter-field">
                        <label htmlFor="statistics-end-date">To</label>
                        <DateInput key={dateReset} id="statistics-end-date" value={filters.endDate} showErrorOnBlur
                            onValidityChange={setEndValid}
                            aria-invalid={invalidDateRange || undefined}
                            aria-describedby={invalidDateRange ? "statistics-date-range-error" : undefined}
                            onChange={(value) => updateFilter("endDate", value)} />
                    </div>
                    {isSupervisor && (
                        <>
                            <div className="statistics-filter-field">
                                <label htmlFor="statistics-intern">Intern</label>
                                <select id="statistics-intern" name="internId" value={filters.internId}
                                    onChange={(event) => updateFilter("internId", event.target.value)}>
                                    <option value="">All interns</option>
                                    {interns.map((intern) => (
                                        <option key={intern.id} value={intern.id}>{intern.firstName} {intern.lastName}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="statistics-filter-field">
                                <label htmlFor="statistics-project">Project</label>
                                <select id="statistics-project" name="projectId" value={filters.projectId}
                                    onChange={(event) => updateFilter("projectId", event.target.value)}>
                                    <option value="">All projects</option>
                                    {projects.map((project) => (
                                        <option key={project.id} value={project.id}>
                                            {project.name}{project.archivedAt ? " (archived)" : ""}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </>
                    )}
                    <button type="button" className="statistics-clear-button" onClick={clearFilters}>
                        Clear
                    </button>
                </div>

                {!isSupervisor && statistics?.filters.projectId && (
                    <p className="statistics-note">Showing task time for {statistics.byProject[0]?.name || "one project"}. Use Clear to show all projects.</p>
                )}
                {statistics?.filters.taskId && <p className="statistics-note">Task filter active. Use Clear to show all tasks.</p>}

                {invalidDateRange && (
                    <p id="statistics-date-range-error" className="statistics-error" role="alert">
                        The end date must be on or after the start date.
                    </p>
                )}

                {error && <p className="statistics-error" role="alert">{error}</p>}
                {filterError && <p className="statistics-error" role="alert">
                    Could not load the Intern and project filters.{" "}
                    <button type="button" onClick={() => setFilterAttempt((attempt) => attempt + 1)}>Retry filters</button>
                </p>}
                {isLoading && <p className="statistics-empty">Loading statistics...</p>}

                {!isLoading && statistics && (
                    <>
                        {view === "intern" && <section className="statistics-progress">
                            <h2>{hasAppliedDateRange ? "Period statistics" : "Internship progress"}</h2>
                            <p>{hasAppliedDateRange
                                ? "For the selected date range."
                                : `${statistics.progress.endedDate
                                    ? "From the start of the internship through its end date."
                                    : "From the start of the internship through today."}${statistics.filters.projectId ? " Project filters do not change this progress." : ""}`}</p>
                            {!hasAppliedDateRange && (statistics.progress.endedDate
                                ? <p>Internship ended: {formatDate(statistics.progress.endedDate)}</p>
                                : statistics.progress.targetEndDate && <p>100th working day: {formatDate(statistics.progress.targetEndDate)}</p>)}
                            <div className="statistics-summary">
                                {hasAppliedDateRange ? (
                                    <>
                                        <SummaryCard title="Presence in period" durationMs={statistics.totals.attendanceDurationMs} />
                                        <SummaryCard title="Expected in period" durationMs={statistics.totals.expectedPresenceDurationMs} />
                                        <SummaryCard title="Difference" durationMs={statistics.totals.attendanceDifferenceMs} signed />
                                    </>
                                ) : (
                                    <>
                                        <SummaryCard title="Presence to date" durationMs={statistics.progress.attendanceDurationMs} />
                                        <SummaryCard title="Expected by today" durationMs={statistics.progress.expectedToDateDurationMs} />
                                        <SummaryCard title="Difference" durationMs={statistics.progress.differenceDurationMs} signed />
                                        <SummaryCard title="Full internship target" durationMs={statistics.progress.targetDurationMs} />
                                        <SummaryCard
                                            title={statistics.progress.endedDate ? "Short of 100-day target" : "Hours remaining"}
                                            durationMs={statistics.progress.remainingToTargetDurationMs}
                                            exceededText={statistics.progress.overTargetDurationMs > 0
                                                ? `Target exceeded by ${formatHours(statistics.progress.overTargetDurationMs)} h`
                                                : ""}
                                        />
                                    </>
                                )}
                            </div>
                        </section>}
                        {view === "project" && <div className="statistics-summary"><SummaryCard title="Task time in period" durationMs={statistics.totals.taskDurationMs} /></div>}
                        <div className="statistics-switches" role="group" aria-label="Period breakdown">
                            {["day", "week", "month"].map((value) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
                        </div>

                        {statistics.totals.attendanceDurationMs === 0 && statistics.totals.taskDurationMs === 0 ? (
                            <p className="statistics-empty">No completed attendance or task time entries for these filters.</p>
                        ) : (
                            <>
                                <section className="statistics-section">
                                    <h2>Hours by {period}</h2>
                                    <PeriodTable key={`${view}-${period}`} rows={statistics[{ day: "byDay", week: "byWeek", month: "byMonth" }[period]]} labelKey={{ day: "date", week: "weekStarting", month: "month" }[period]} periodType={period} view={view} onSelectPeriod={drillDown} />
                                </section>

                                <section className="statistics-breakdowns">
                                    {view === "project" && <>
                                    <Breakdown title="Hours by project (task time)" rows={statistics.byProject} labelKey="name" onSelect={(row) => drillDown({ projectId: row.id, taskId: "" })} />
                                    <Breakdown title="Hours by task" rows={statistics.byTask} labelKey="title" onSelect={(row) => drillDown({ taskId: row.id })} />
                                    </>}
                                    {isSupervisor && (
                                        <details className="statistics-section statistics-intern-breakdown statistics-collapsible">
                                            <summary>Hours by intern</summary>
                                            <table className={view === "project" ? "statistics-task-time-table" : undefined}>
                                                <thead><tr><th>Intern</th>{view === "intern" ? <><th>Presence</th><th>Expected</th><th>Difference</th></> : <th>Task time</th>}</tr></thead>
                                                <tbody>
                                                    {statistics.byIntern.map((intern) => (
                                                        <tr key={intern.internId}>
                                                            <th scope="row">
                                                                <button type="button" className="statistics-drilldown" onClick={() => drillDown({ internId: intern.internId })}>
                                                                    {intern.firstName} {intern.lastName}
                                                                </button>
                                                            </th>
                                                            {view === "intern" ? <>
                                                                <td>{formatHours(intern.attendanceDurationMs)}</td>
                                                                <td>{formatMaybeHours(intern.expectedPresenceDurationMs)}</td>
                                                                <td>{formatMaybeHours(intern.attendanceDifferenceMs, true)}</td>
                                                            </> : <td>{formatHours(intern.taskDurationMs)}</td>}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </details>
                                    )}
                                </section>
                            </>
                        )}
                        <p className="statistics-note">Only completed entries are included. Time zone: {statistics.timeZone}.</p>
                    </>
                )}
            </div>
        </AppLayout>
    )
}

function SummaryCard({ title, durationMs, signed = false, exceeded = false, exceededText = "" }) {
    const statusText = exceededText || (exceeded ? "Target exceeded" : "")
    return (
        <article className="statistics-card">
            <h2>{title}</h2>
            <strong>{formatMaybeHours(durationMs, signed)}{durationMs === null ? "" : " h"}</strong>
            {statusText && <span className="statistics-exceeded">{statusText}</span>}
        </article>
    )
}

function PeriodTable({ rows, labelKey, periodType = "day", view, onSelectPeriod }) {
    const [visibleCount, setVisibleCount] = useState(10)
    const orderedRows = [...rows].sort((a, b) => b[labelKey].localeCompare(a[labelKey]))
    const nextCount = [25, 50, 100].find((count) => count > visibleCount) ?? rows.length
    const nextVisibleCount = Math.min(nextCount, rows.length)
    if (!rows.length) return <p className="statistics-empty">No entries.</p>

    return (
        <div className="statistics-table-wrap">
            <table className={view === "project" ? "statistics-task-time-table" : undefined}>
                <thead><tr><th>#</th><th>Period</th>{view === "intern" ? <><th>Presence</th><th>Expected</th><th>Difference</th></> : <th>Task time</th>}</tr></thead>
                <tbody>
                    {orderedRows.slice(0, visibleCount).map((row, index) => (
                        <tr key={row[labelKey]}>
                            <td className="statistics-row-number">#{index + 1}</td>
                            <th scope="row">
                                <button type="button" className="statistics-drilldown" onClick={() => onSelectPeriod(getPeriodRange(row[labelKey], periodType))}>
                                    {periodType === "week" ? formatWeekLabel(row[labelKey])
                                        : periodType === "day" ? formatDate(row[labelKey]) : row[labelKey]}
                                </button>
                            </th>
                            {view === "intern" ? <>
                                <td>{formatHours(row.attendanceDurationMs)}</td>
                                <td>{formatMaybeHours(row.expectedPresenceDurationMs)}</td>
                                <td>{formatMaybeHours(row.attendanceDifferenceMs, true)}</td>
                            </> : <td>{formatHours(row.taskDurationMs)}</td>}
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="statistics-row-controls">
                <span role="status">Showing {Math.min(visibleCount, rows.length)} of {rows.length} periods · newest first</span>
                {visibleCount < rows.length && (
                    <button type="button" onClick={() => setVisibleCount(nextVisibleCount)}>
                        Show more
                    </button>
                )}
                {visibleCount > 10 && rows.length > 10 && (
                    <button type="button" onClick={() => setVisibleCount(10)}>Show less</button>
                )}
            </div>
        </div>
    )
}

function getPeriodRange(value, periodType) {
    const startDate = periodType === "month" ? `${value}-01` : value
    const end = new Date(`${startDate}T00:00:00.000Z`)
    if (periodType === "week") end.setUTCDate(end.getUTCDate() + 6)
    if (periodType === "month") end.setUTCMonth(end.getUTCMonth() + 1, 0)
    return { startDate, endDate: end.toISOString().slice(0, 10) }
}

function formatWeekLabel(weekStarting) {
    const thursday = new Date(`${weekStarting}T00:00:00.000Z`)
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7))
    const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
    const weekNumber = Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7)
    return `Week ${weekNumber}, ${thursday.getUTCFullYear()}`
}

function Breakdown({ title, rows, labelKey, onSelect }) {
    const Container = labelKey === "title" ? "details" : "section"
    return (
        <Container className="statistics-section statistics-collapsible">
            {labelKey === "title" ? <summary>{title}</summary> : <h2>{title}</h2>}
            {!rows.length ? <p className="statistics-empty">No entries.</p> : (
                <div className="statistics-table-wrap">
                    <table className="statistics-task-time-table">
                        <thead><tr><th>{labelKey === "name" ? "Project" : "Task"}</th><th>Hours</th></tr></thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.id}>
                                    <th scope="row">
                                        <button type="button" className="statistics-drilldown" onClick={() => onSelect(row)}>
                                            {row[labelKey]}{row.projectName ? ` · ${row.projectName}` : ""}
                                        </button>
                                    </th>
                                    <td>{formatHours(row.durationMs)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Container>
    )
}

function formatHours(durationMs) {
    return (durationMs / (60 * 60 * 1000)).toFixed(2)
}

function formatMaybeHours(durationMs, signed = false) {
    if (durationMs === null || durationMs === undefined) return "—"
    const hours = formatHours(Math.abs(durationMs))
    if (!signed) return hours
    if (durationMs > 0) return `+${hours}`
    if (durationMs < 0) return `-${hours}`
    return hours
}

export default Statistics
