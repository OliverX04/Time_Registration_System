import PresenceSchedule from "./PresenceSchedule.jsx"
import "../styles/internManagement.css"

import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import {
    getInterns,
    supervisorCountsChanged,
    activateIntern,
    deactivateIntern,
    updateProjectAssignment
} from "../services/internshipService.js"
import { getProjects } from "../services/projectService.js"

function InternManagementPanel() {
    const [scheduleIntern, setScheduleIntern] = useState(null)
    const pageSize = 20
    const [interns, setInterns] = useState([])
    const [error, setError] = useState("")
    const [busy, setBusy] = useState(false)
    const [projects, setProjects] = useState([])
    const [message, setMessage] = useState("")
    const feedback = useRef(null)
    const showResult = useRef(false)
    useEffect(() => {
        if (message && showResult.current) {
            feedback.current?.focus()
            showResult.current = false
        }
    }, [message])
    const [search, setSearch] = useState("")
    const [filters, setFilters] = useSearchParams()
    const requestedStatus = filters.get("status")
    const statusFilter = ["awaiting", "active", "former"].includes(requestedStatus) ? requestedStatus : "all"
    const projectFilter = filters.get("project") || ""
    const [loading, setLoading] = useState(true)
    const [listError, setListError] = useState("")
    const [version, setVersion] = useState(0)
    useAutoRefresh(() => setVersion((value) => value + 1), !busy && !scheduleIntern)
    const [page, setPage] = useState(1)
    const [deactivationCandidate, setDeactivationCandidate] = useState(null)
    const [deactivationOutcome, setDeactivationOutcome] = useState("COMPLETED")
    const [activationCandidate, setActivationCandidate] = useState(null)
    const [activationStartDate, setActivationStartDate] = useState("")
    const [activationError, setActivationError] = useState("")

    // Opening the badge on this same page must also clear any local search and pagination.
    const location = useLocation()
    const [lastBadgeVisit, setLastBadgeVisit] = useState(null)
    if (location.state?.showAwaiting && location.key !== lastBadgeVisit) {
        setLastBadgeVisit(location.key)
        setSearch("")
        setPage(1)
    }

    const filteredInterns = useMemo(() => {
        const normalizedSearch = search.trim().toLocaleLowerCase()
        return interns.filter((intern) => {
            const status = getInternStatus(intern)
            const matchesStatus = statusFilter === "all" || status === statusFilter
            const searchableText = [
                intern.firstName,
                intern.lastName,
                intern.email,
                ...intern.currentProjects.map((project) => project.name)
            ].filter(Boolean).join(" ").toLocaleLowerCase()
            return matchesStatus && (!projectFilter || intern.currentProjects.some((project) => project.id === projectFilter))
                && (!normalizedSearch || searchableText.includes(normalizedSearch))
        })
    }, [interns, search, statusFilter, projectFilter])

    function changeFilter(key, value) {
        const next = new URLSearchParams(filters)
        if (key === "project") next.delete("from")
        if (value) next.set(key, value)
        else next.delete(key)
        setFilters(next)
        setPage(1)
    }

    const pageCount = Math.max(1, Math.ceil(filteredInterns.length / pageSize))
    if (page > pageCount) setPage(pageCount)
    const visibleInterns = filteredInterns.slice((page - 1) * pageSize, page * pageSize)

    // A mutation cancels any older list request and reloads both lists when it finishes.
    useEffect(() => {
        if (busy) return
        let cancelled = false

        async function loadInterns() {
            try {
                const [data, availableProjects] = await Promise.all([getInterns(), getProjects()])
                if (!cancelled) {
                    setInterns(data)
                    setProjects(availableProjects)
                    setListError("")
                }
            } catch (err) {
                if (!cancelled) setListError(err.message)
            } finally {
                if (!cancelled) setLoading(false)
            }
        }

        loadInterns()

        return () => {
            cancelled = true
        }
    }, [version, busy])

    async function handleProjectAssignment(intern, project, action) {
        if (busy) return false
        setBusy(true)
        setError("")
        setMessage("")
        try {
            await updateProjectAssignment(intern.id, project.id, action)
            setMessage(`${project.name} assignment ${action === "end" ? "ended" : "added"} for ${intern.firstName} ${intern.lastName}.`)
            return true
        } catch (err) {
            setError(err.message)
            return false
        } finally {
            setBusy(false)
        }
    }

    function handleActivate(intern) {
        if (busy) return
        setError("")
        setMessage("")
        setActivationError("")
        setActivationStartDate(todayDate())
        setActivationCandidate(intern)
    }

    async function confirmActivate(event) {
        event.preventDefault()
        if (busy || !activationCandidate) return

        setBusy(true)
        setActivationError("")
        try {
            const { notification } = await activateIntern(activationCandidate.id, activationStartDate)
            window.dispatchEvent(new Event(supervisorCountsChanged))
            showResult.current = true
            setActivationCandidate(null)
            setMessage(`${activationCandidate.firstName} ${activationCandidate.lastName} was activated. ${notification ?? ""}`)
        } catch (err) {
            setActivationError(err.fieldErrors?.startDate || err.message)
        } finally {
            setBusy(false)
        }
    }

    function handleDeactivate(intern) {
        setError("")
        setMessage("")
        setDeactivationOutcome("COMPLETED")
        setDeactivationCandidate(intern)
    }

    async function confirmDeactivate(event) {
        event.preventDefault()
        if (busy || !deactivationCandidate) return

        setBusy(true)
        setError("")

        try {
            await deactivateIntern(deactivationCandidate.id, deactivationOutcome)
            window.dispatchEvent(new Event(supervisorCountsChanged))
            showResult.current = true
            setMessage(`Internship ended for ${deactivationCandidate.firstName} ${deactivationCandidate.lastName}.`)
            setDeactivationCandidate(null)
        } catch (err) {
            setError(err.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <section className="intern-management">
            <h1>Interns</h1>

            <div className="intern-list-controls">
                <label>
                    <span>Search Interns</span>
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => {
                            setSearch(event.target.value)
                            setPage(1)
                        }}
                        placeholder="Name, email or project"
                    />
                </label>
                <label>
                    <span>Status</span>
                    <select
                        value={statusFilter}
                        onChange={(event) => changeFilter("status", event.target.value === "all" ? "" : event.target.value)}
                    >
                        <option value="all">All statuses</option>
                        <option value="active">Active</option>
                        <option value="awaiting">Awaiting activation</option>
                        <option value="former">Former interns</option>
                    </select>
                </label>
                <label>
                    <span>Current project</span>
                    <select value={projectFilter} disabled={loading} onChange={(event) => changeFilter("project", event.target.value)}>
                        <option value="">All projects</option>
                        {projectFilter && !projects.some((project) => project.id === projectFilter) && (
                            <option value={projectFilter}>{loading ? "Loading project…" : "Unavailable project"}</option>
                        )}
                        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                    </select>
                </label>
                {!loading && <p className="intern-result-count">{filteredInterns.length} {filteredInterns.length === 1 ? "Intern" : "Interns"}</p>}
            </div>
            {projectFilter && filters.get("from") === "archive" && (
                <p>Select End beside the project you want to archive for each assigned Intern.{" "}
                    <Link to={`/supervisor-dashboard/projects?archive=${encodeURIComponent(projectFilter)}`}>Back to project archiving</Link>
                </p>
            )}

            {listError && <p className="intern-error-message" role="alert">{listError}</p>}
            {error && (
                <p className="intern-error-message" role="alert">
                    {error}
                </p>
            )}
            {message && <p ref={feedback} tabIndex={-1} className="success-message" role="status">{message}</p>}



            {activationCandidate && <ActivationDialog
                intern={activationCandidate}
                startDate={activationStartDate}
                setStartDate={setActivationStartDate}
                busy={busy}
                error={activationError}
                onSubmit={confirmActivate}
                onCancel={() => setActivationCandidate(null)}
            />}

            {deactivationCandidate && (
                <InternDialog titleId="intern-deactivation-title" busy={busy}
                    onCancel={() => { setDeactivationCandidate(null); setError("") }}>
                    <form onSubmit={confirmDeactivate}>
                        <h2 id="intern-deactivation-title">
                            End the internship for {deactivationCandidate.firstName} {deactivationCandidate.lastName}?
                        </h2>
                        <p>{deactivationCandidate.email}</p>
                        {deactivationCandidate.currentProjects.length > 0 && (
                            <p>This closes the Intern’s project and task assignments in <strong>{deactivationCandidate.currentProjects.map((project) => project.name).join(", ")}</strong>.</p>
                        )}
                        <p>The Intern will lose login access. Supervisors can still view their recorded hours.</p>
                        <label htmlFor="intern-deactivation-outcome">Outcome</label>
                        <select
                            id="intern-deactivation-outcome"
                            value={deactivationOutcome}
                            onChange={(event) => setDeactivationOutcome(event.target.value)}
                            disabled={busy}
                        >
                            <option value="COMPLETED">Completed</option>
                            <option value="DISCONTINUED">Discontinued</option>
                        </select>
                        {error && <p className="intern-error-message" role="alert">{error}</p>}
                        <div className="intern-deactivation-actions">
                            <button
                                type="button"
                                className="intern-dialog-cancel"
                                disabled={busy}
                                onClick={() => { setDeactivationCandidate(null); setError("") }}
                            >
                                Cancel
                            </button>
                            <button type="submit" className="intern-button deactivate-button" disabled={busy}>
                                {busy ? "Ending internship…" : "End internship"}
                            </button>
                        </div>
                    </form>
                </InternDialog>
            )}

            {loading && <p role="status">Loading Interns…</p>}
            {!loading && interns.length === 0 && !error && !listError && (
                <p>No registered interns found.</p>
            )}

            {interns.length > 0 && filteredInterns.length === 0 && (
                <p className="intern-empty-state">
                    {projectFilter && !search && statusFilter === "all" ? "No Interns are currently assigned to this project." : "No Interns match these filters."}
                </p>
            )}

            {filteredInterns.length > 0 && (
                <>
                    <div className="intern-table-wrap">
                        <table className="intern-table">
                            <thead>
                                <tr><th>Intern</th><th>Projects</th><th>Status</th><th>Actions</th></tr>
                            </thead>
                            <tbody>
                                {visibleInterns.map((intern) => (
                                    <Fragment key={intern.id}>
                                        <tr>
                                            <th scope="row">
                                                <strong>{intern.firstName} {intern.lastName}</strong>
                                                <span>{intern.email}</span>
                                            </th>
                                            <td>
                                                <span className="intern-mobile-label">Projects</span>
                                                <InternProjects intern={intern} projects={projects} busy={busy} onChange={handleProjectAssignment} />
                                            </td>
                                            <td>
                                                <span className="intern-mobile-label">Status</span>
                                                <span className={statusClassName(getInternStatus(intern))}>
                                                    {statusLabel(getInternStatus(intern), intern.lastOutcome)}
                                                </span>
                                                {!intern.internshipId && intern.lastEndedAt && (
                                                    <div>{formatDate(intern.lastEndedAt)}</div>
                                                )}
                                            </td>
                                            <td className="intern-actions">
                                                {Boolean(intern.isEnabled) && <button type="button" className="intern-dialog-cancel" disabled={busy} onClick={() => setScheduleIntern(intern)}>Expected hours</button>}
                                                {intern.internshipId ? (
                                                    <button type="button" className="intern-button deactivate-button" disabled={busy} onClick={() => handleDeactivate(intern)}>
                                                        End internship
                                                    </button>
                                                ) : (
                                                    <button type="button" className="intern-button activate-button" disabled={busy} onClick={() => handleActivate(intern)}>
                                                        Activate
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                        {scheduleIntern?.id === intern.id && <tr className="intern-schedule-row"><td colSpan={4}>
                                            {scheduleIntern && <PresenceSchedule key={scheduleIntern.id} intern={scheduleIntern} onCancel={() => setScheduleIntern(null)} onSaved={() => {
                                                setVersion((value) => value + 1)
                                                setScheduleIntern(null)
                                                setMessage("Presence schedule saved.")
                                            }} />}
                                        </td></tr>}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {filteredInterns.length > pageSize && (
                        <div className="intern-pagination" aria-label="Intern list pages">
                            <span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredInterns.length)} of {filteredInterns.length}</span>
                            <div>
                                <button type="button" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
                                <span>Page {page} of {pageCount}</span>
                                <button type="button" disabled={page === pageCount} onClick={() => setPage((current) => current + 1)}>Next</button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </section>
    )
}

function InternProjects({ intern, projects, busy, onChange }) {
    const [selectedId, setSelectedId] = useState("")
    const [endingId, setEndingId] = useState("")
    const current = intern.currentProjects
    const canManage = Boolean(intern.internshipId && intern.isEnabled)
    const available = projects.filter((project) => !current.some((assigned) => assigned.id === project.id))
    const selected = available.find((project) => project.id === selectedId)
    const ending = current.find((project) => project.id === endingId)
    const name = `${intern.firstName} ${intern.lastName}`
    return (
        <>
            {current.length ? (
                <ul className="intern-project-list">
                    {current.map((project) => (
                        <li key={project.id}>
                            <span>{project.name}</span>
                            {canManage && <button type="button" className="intern-dialog-cancel" disabled={busy}
                                aria-label={`End ${project.name} assignment for ${name}`}
                                onClick={() => setEndingId(project.id)}>End</button>}
                        </li>
                    ))}
                </ul>
            ) : <span>{!intern.internshipId && intern.lastProjectName ? `Last project: ${intern.lastProjectName}` : "Unassigned"}</span>}
            {canManage && (ending ? (
                <div className="intern-project-confirm">
                    <p>End {name}’s assignment to <strong>{ending.name}</strong>? Their task assignments in this project will also end. Recorded time is kept.</p>
                    <div className="intern-project-controls">
                        <button type="button" className="intern-dialog-cancel" disabled={busy} onClick={() => setEndingId("")}>Cancel</button>
                        <button type="button" className="intern-button deactivate-button" disabled={busy}
                            onClick={async () => { if (await onChange(intern, ending, "end")) setEndingId("") }}>End assignment</button>
                    </div>
                </div>
            ) : available.length > 0 && (
                <div className="intern-project-controls">
                    <select aria-label={`Choose project to add for ${name}`} value={selected?.id || ""} disabled={busy}
                        onChange={(event) => setSelectedId(event.target.value)}>
                        <option value="">Choose project to add</option>
                        {available.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                    </select>
                    <button type="button" className="intern-button activate-button" disabled={busy || !selected}
                        onClick={async () => { if (await onChange(intern, selected, "add")) setSelectedId("") }}>Add project</button>
                </div>
            ))}
        </>
    )
}

function InternDialog({ titleId, busy, onCancel, children }) {
    const dialog = useRef(null)

    useEffect(() => {
        const element = dialog.current
        const trigger = document.activeElement
        element.showModal()
        element.querySelector(".intern-dialog-cancel")?.focus()
        return () => {
            element.close()
            trigger?.focus()
        }
    }, [])

    return (
        <dialog className="intern-dialog" ref={dialog} aria-labelledby={titleId}
            onCancel={(event) => { event.preventDefault(); if (!busy) onCancel() }}>
            {children}
        </dialog>
    )
}

function ActivationDialog({ intern, startDate, setStartDate, busy, error, onSubmit, onCancel }) {
    return (
        <InternDialog titleId="intern-activation-title" busy={busy} onCancel={onCancel}>
            <form onSubmit={onSubmit}>
                <h2 id="intern-activation-title">Activate {intern.firstName} {intern.lastName}?</h2>
                <p>{intern.email}</p>
                <p>Choose the first day of their internship.</p>
                <label htmlFor="intern-activation-start">Internship start date</label>
                <input id="intern-activation-start" type="date" value={startDate} max={todayDate()} required disabled={busy}
                    aria-describedby="intern-activation-hint" aria-invalid={Boolean(error)}
                    onChange={(event) => setStartDate(event.target.value)} />
                <small id="intern-activation-hint">Use the actual first day, even if it was earlier this week. Attendance can then be added for the missed days.</small>
                {error && <p className="intern-error-message" role="alert">{error}</p>}
                <div className="intern-deactivation-actions">
                    <button type="button" className="intern-dialog-cancel" disabled={busy} onClick={onCancel}>Cancel</button>
                    <button type="submit" className="intern-button activate-button" disabled={busy}>
                        {busy ? "Activating..." : "Activate intern"}
                    </button>
                </div>
            </form>
        </InternDialog>
    )
}

function todayDate() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date())
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    return `${values.year}-${values.month}-${values.day}`
}

function getInternStatus(intern) {
    if (intern.internshipId) return "active"
    if (intern.lastEndedAt) return "former"
    return "awaiting"
}

function statusClassName(status) {
    if (status === "active") return "intern-active"
    if (status === "former") return "intern-inactive"
    return "intern-awaiting"
}

function statusLabel(status, lastOutcome) {
    if (status === "active") return "Active"
    if (status === "former") return lastOutcome ? `Former · ${lastOutcome.toLowerCase()}` : "Former"
    return "Awaiting activation"
}

function formatDate(value) {
    return `Ended ${new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Europe/Copenhagen"
    }).format(new Date(value))}`
}

export default InternManagementPanel
