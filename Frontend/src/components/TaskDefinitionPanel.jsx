import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import TaskTimeCorrectionForm from "./TaskTimeCorrectionForm.jsx"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { DateTimePicker } from "./TimePicker.jsx"
import { getInterns } from "../services/internshipService.js"
import {
    createProjectTask,
    getProjects,
    getProjectTasks,
    updateProjectTask
} from "../services/projectService.js"
import {
    assignTaskToIntern,
    createTaskTimeEntry,
    endTaskAssignment,
    getManagedTaskAssignments,
    getTaskTimeHistory,
    getTaskTimeAssignments,
    joinTask,
    leaveTask,
    updateTaskNote
} from "../services/taskTimeService.js"
import "../styles/taskTime.css"

function getWorkspace(isSupervisor) {
    return Promise.all([
        getProjects(),
        isSupervisor ? getInterns() : [],
        isSupervisor ? getManagedTaskAssignments() : getTaskTimeAssignments()
    ])
}

function TaskDefinitionPanel({ user }) {
    const userRole = user?.role
    const isSupervisor = userRole === "SUPERVISOR"
    const [filters, setFilters] = useSearchParams()
    const requestedProject = filters.get("project")
    const [projects, setProjects] = useState([])
    const [tasks, setTasks] = useState([])
    const [createdTaskId, setCreatedTaskId] = useState("")
    const createdRow = useRef(null)
    const [loadingTasks, setLoadingTasks] = useState(false)
    const [interns, setInterns] = useState([])
    const [assignments, setAssignments] = useState([])
    const [expandedTaskId, setExpandedTaskId] = useState("")
    const [historyTaskId, setHistoryTaskId] = useState("")
    const [taskHistory, setTaskHistory] = useState(null)
    const [isHistoryLoading, setIsHistoryLoading] = useState(false)
    const [historyError, setHistoryError] = useState("")
    const historyRequestId = useRef(0)
    const [editingTaskId, setEditingTaskId] = useState("")
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [createTitle, setCreateTitle] = useState("")
    const [createDescription, setCreateDescription] = useState("")
    const [editTitle, setEditTitle] = useState("")
    const [editDescription, setEditDescription] = useState("")
    const [drafts, setDrafts] = useState({})
    const [isLoading, setIsLoading] = useState(true)
    const [busyAction, setBusyAction] = useState("")
    const [refreshFailed, setRefreshFailed] = useState(false)
    const [error, setError] = useState("")
    const [success, setSuccess] = useState("")
    const [defaultProjectId, setDefaultProjectId] = useState("")
    const selectedProject = requestedProject
        ? projects.find((project) => project.id === requestedProject)
        : projects.find((project) => project.id === defaultProjectId) ?? projects[0]
    const selectedProjectId = selectedProject?.id || ""
    const isAssignmentFilterActive = userRole === "INTERN" && filters.get("assigned") === "1"
    const visibleTasks = tasks.filter((task) => task.projectId === selectedProjectId
        && (!isAssignmentFilterActive || assignments.some((assignment) => assignment.taskId === task.id)))
    const activeInterns = useMemo(
        () => interns.filter((intern) => intern.isEnabled && intern.internshipId),
        [interns]
    )

    useEffect(() => {
        let cancelled = false

        async function loadWorkspace() {
            setIsLoading(true)

            try {
                const [loadedProjects, loadedInterns, loadedAssignments] = await getWorkspace(isSupervisor)

                if (cancelled) return
                setProjects(loadedProjects)
                setDefaultProjectId(loadedProjects[0]?.id ?? "")
                setInterns(loadedInterns)
                setAssignments(loadedAssignments)
            } catch (err) {
                if (!cancelled) setError(err.message)
            } finally {
                if (!cancelled) setIsLoading(false)
            }
        }

        loadWorkspace()
        return () => { cancelled = true }
    }, [isSupervisor])

    useEffect(() => {
        let cancelled = false

        async function loadTasks() {
            historyRequestId.current += 1
            setTasks([])
            setExpandedTaskId("")
            setHistoryTaskId("")
            setTaskHistory(null)
            setIsHistoryLoading(false)
            setHistoryError("")
            setEditingTaskId("")
            setShowCreateForm(false)
            setCreateTitle("")
            setCreateDescription("")
            if (!selectedProjectId) {
                setLoadingTasks(false)
                return
            }

            try {
                setLoadingTasks(true)
                const loadedTasks = await getProjectTasks(selectedProjectId)
                if (!cancelled) setTasks(loadedTasks)
            } catch (err) {
                if (!cancelled) setError(err.message)
            } finally {
                if (!cancelled) setLoadingTasks(false)
            }
        }

        loadTasks()
        return () => { cancelled = true }
    }, [selectedProjectId])

    useEffect(() => {
        if (createdTaskId) createdRow.current?.focus()
    }, [createdTaskId])

    // Ignore reads started before a project switch or a local save.
    const refreshId = useRef(0)
    useEffect(() => {
        return () => { refreshId.current += 1 }
    }, [selectedProjectId, busyAction])

    useAutoRefresh(async () => {
        const id = ++refreshId.current
        try {
            const [nextProjects, nextInterns, nextAssignments] = await getWorkspace(isSupervisor)
            if (id !== refreshId.current) return
            const stillAvailable = nextProjects.some((project) => project.id === selectedProjectId)
            const nextTasks = stillAvailable ? await getProjectTasks(selectedProjectId) : []
            if (id !== refreshId.current) return
            setProjects(nextProjects)
            setDefaultProjectId(stillAvailable ? selectedProjectId : nextProjects[0]?.id ?? "")
            setInterns(nextInterns)
            setAssignments(nextAssignments)
            setTasks(nextTasks)
        } catch {
            if (id === refreshId.current) setRefreshFailed(true)
            return
        }
        setRefreshFailed(false)
    }, !isLoading && !loadingTasks && !busyAction)

    async function handleToggleTaskHistory(task, refresh = false) {
        if (historyTaskId === task.id && !refresh) {
            historyRequestId.current += 1
            setHistoryTaskId("")
            setTaskHistory(null)
            setHistoryError("")
            setIsHistoryLoading(false)
            return
        }

        const requestId = historyRequestId.current + 1
        historyRequestId.current = requestId
        setHistoryTaskId(task.id)
        setExpandedTaskId("")
        setEditingTaskId("")
        setTaskHistory(null)
        setHistoryError("")
        setIsHistoryLoading(true)

        try {
            const result = await getTaskTimeHistory(task.id)
            if (historyRequestId.current === requestId) setTaskHistory(result)
        } catch (err) {
            if (historyRequestId.current === requestId) setHistoryError(err.message)
        } finally {
            if (historyRequestId.current === requestId) setIsHistoryLoading(false)
        }
    }

    async function refreshAssignments() {
        const loadedAssignments = isSupervisor
            ? await getManagedTaskAssignments()
            : await getTaskTimeAssignments()
        setAssignments(loadedAssignments)
    }

    function updateDraft(assignmentId, changes) {
        setDrafts((current) => ({
            ...current,
            [assignmentId]: { ...current[assignmentId], ...changes }
        }))
    }

    function clearMessages() {
        setError("")
        setSuccess("")
    }

    async function handleCreateTask(event) {
        event.preventDefault()
        if (!selectedProjectId || busyAction) return
        clearMessages()
        setBusyAction("create")

        try {
            const task = await createProjectTask(selectedProjectId, createTitle, createDescription)
            setTasks((current) => [...current, {
                ...task,
                createdByFirstName: user.firstName,
                createdByLastName: user.lastName,
                createdByRole: userRole
            }].sort(compareTasks))
            setCreateTitle("")
            setCreateDescription("")
            setShowCreateForm(false)
            if (isAssignmentFilterActive) {
                const next = new URLSearchParams(filters)
                next.delete("assigned")
                setFilters(next, { replace: true })
            }
            setCreatedTaskId(task.id)
            setSuccess(isSupervisor ? "Task created." : "Task created. Join the task to record time.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    function startEditing(task) {
        clearMessages()
        setEditingTaskId(task.id)
        setExpandedTaskId("")
        setHistoryTaskId("")
        setTaskHistory(null)
        setEditTitle(task.title)
        setEditDescription(task.description)
    }

    async function handleEditTask(event, task) {
        event.preventDefault()
        if (busyAction) return
        clearMessages()
        setBusyAction(`edit-${task.id}`)

        try {
            const updatedTask = await updateProjectTask(task.projectId, task.id, editTitle, editDescription)
            setTasks((current) => current.map((item) => item.id === task.id ? updatedTask : item).sort(compareTasks))
            setEditingTaskId("")
            setSuccess("Task updated.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleSupervisorAssignment(task, intern, assignment) {
        if (busyAction) return
        clearMessages()

        if (assignment) {
            if (!window.confirm(`Remove ${assignment.internFirstName} ${assignment.internLastName} from ${task.title}?`)) return
            setBusyAction(`remove-${assignment.id}`)

            try {
                await endTaskAssignment(assignment.id)
                await refreshAssignments()
                setSuccess("Assignment removed.")
            } catch (err) {
                setError(err.message)
            } finally {
                setBusyAction("")
            }
            return
        }

        setBusyAction(`assign-${task.id}-${intern.id}`)

        try {
            await assignTaskToIntern(intern.id, task.id)
            await refreshAssignments()
            setSuccess("Assignment added.")
            return true
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleJoinTask(task) {
        if (busyAction) return
        clearMessages()
        setBusyAction(`join-${task.id}`)

        try {
            await joinTask(task.id)
            await refreshAssignments()
            setSuccess("You joined the task.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleLeaveTask(task, assignment) {
        if (busyAction || !window.confirm(`Remove yourself from ${task.title}?`)) return
        clearMessages()
        setBusyAction(`leave-${assignment.id}`)

        try {
            await leaveTask(assignment.id)
            await refreshAssignments()
            setExpandedTaskId("")
            setSuccess("You left the task.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleSaveNote(assignment) {
        if (busyAction) return
        clearMessages()
        setBusyAction(`note-${assignment.id}`)

        try {
            const saved = await updateTaskNote(assignment.id, drafts[assignment.id]?.note ?? assignment.internNote ?? "")
            setAssignments((current) => current.map((item) => item.id === saved.id ? saved : item))
            updateDraft(assignment.id, { note: undefined })
            setSuccess("Your task note was saved.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleRegisterTime(event, assignment) {
        event.preventDefault()
        if (busyAction) return
        clearMessages()

        const draft = drafts[assignment.id]
        const start = Date.parse(draft?.startedAt)
        const end = Date.parse(draft?.endedAt)
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
            setError("Choose a valid time range. End must be after start.")
            return
        }

        setBusyAction(`time-${assignment.id}`)

        try {
            await createTaskTimeEntry(assignment.id, new Date(start).toISOString(), new Date(end).toISOString())
            updateDraft(assignment.id, { startedAt: "", endedAt: "" })
            setSuccess("Task time saved.")
        } catch (err) {
            setError(Object.values(err.fieldErrors ?? {}).join(" ") || err.message)
        } finally {
            setBusyAction("")
        }
    }

    if (isLoading) return <p className="task-helper">Loading tasks...</p>

    return (
        <section className="task-workspace">
            <div className="task-toolbar">
                {projects.length === 1 && selectedProject && <h2>{selectedProject.name}</h2>}
                {(projects.length > 1 || (projects.length === 1 && !selectedProject)) && (
                    <div className="form-group task-project-select">
                        <label htmlFor="task-project">Project</label>
                        <select
                            id="task-project"
                            value={selectedProjectId}
                            disabled={Boolean(busyAction)}
                            onChange={(event) => {
                                const next = new URLSearchParams(filters)
                                next.set("project", event.target.value)
                                setFilters(next)
                                clearMessages()
                            }}
                        >
                            {!selectedProject && <option value="">Choose an active project</option>}
                            {projects.map((project) => (
                                <option key={project.id} value={project.id}>{project.name}</option>
                            ))}
                        </select>
                    </div>
                )}
                {userRole === "INTERN" && selectedProject && (
                    <label className="task-assignment-filter">
                        <input type="checkbox" checked={isAssignmentFilterActive}
                            onChange={(event) => {
                                const next = new URLSearchParams(filters)
                                if (event.target.checked) next.set("assigned", "1")
                                else next.delete("assigned")
                                setFilters(next)
                            }} />
                        My assigned tasks
                    </label>
                )}
            </div>

            {error && <p className="error-message" role="alert">{error}</p>}
            {refreshFailed && <p role="status">Could not refresh tasks. Retrying automatically.</p>}
            {success && <p className="success-message" role="status">{success}</p>}

            {!selectedProject ? (
                <p className="task-empty">
                    {requestedProject ? (
                        <>This project is unavailable. <Link to={isSupervisor ? "/supervisor-dashboard/projects" : "/intern-dashboard/tasks"}>
                            {isSupervisor ? "View projects" : "View my tasks"}
                        </Link></>
                    ) : isSupervisor ? (
                        <>No active projects yet. <Link to="/supervisor-dashboard/projects">Create a project</Link></>
                    ) : "You do not have an active project yet. Ask a Supervisor to assign one."}
                </p>
            ) : (
                <>
                    <button
                        className="project-action project-action-primary"
                        type="button"
                        onClick={() => setShowCreateForm((current) => !current)}
                    >
                        {showCreateForm ? "Cancel" : "Create task"}
                    </button>

                    {showCreateForm && (
                        <form className="task-inline-form" onSubmit={handleCreateTask}>
                            <TaskFields
                                title={createTitle}
                                description={createDescription}
                                setTitle={setCreateTitle}
                                setDescription={setCreateDescription}
                                disabled={Boolean(busyAction)}
                                prefix="create"
                            />
                            <button className="auth-button" type="submit" disabled={Boolean(busyAction)}>
                                {busyAction === "create" ? "Creating..." : "Create task"}
                            </button>
                        </form>
                    )}

                    {loadingTasks ? <p className="task-helper" role="status">Loading tasks…</p> : visibleTasks.length === 0 ? (
                        <p className="task-empty task-list-empty">
                            {isAssignmentFilterActive ? "No assigned tasks here. Clear My assigned tasks to see tasks you can join." : "No tasks in this project yet."}
                        </p>
                    ) : (
                        <ul className="task-workspace-list">
                            {visibleTasks.map((task) => {
                                const taskAssignments = assignments.filter((assignment) => assignment.taskId === task.id)
                                const ownAssignment = isSupervisor ? null : taskAssignments[0]
                                const canEdit = isSupervisor || task.createdByRole === "INTERN"
                                const creatorName = [task.createdByFirstName, task.createdByLastName].filter(Boolean).join(" ")

                                return (
                                    <li className="task-workspace-row" key={task.id}
                                        ref={task.id === createdTaskId ? createdRow : null} tabIndex={-1}>
                                        {editingTaskId === task.id ? (
                                            <form className="task-inline-form" onSubmit={(event) => handleEditTask(event, task)}>
                                                <TaskFields
                                                    title={editTitle}
                                                    description={editDescription}
                                                    setTitle={setEditTitle}
                                                    setDescription={setEditDescription}
                                                    disabled={Boolean(busyAction)}
                                                    prefix={`edit-${task.id}`}
                                                />
                                                <div className="task-row-actions">
                                                    <button className="project-action project-action-primary" type="submit" disabled={Boolean(busyAction)}>Save</button>
                                                    <button className="project-action" type="button" disabled={Boolean(busyAction)} onClick={() => setEditingTaskId("")}>Cancel</button>
                                                </div>
                                            </form>
                                        ) : (
                                            <>
                                                <div className="task-row-summary">
                                                    <div className="task-row-heading">
                                                        <strong>{task.title}</strong>
                                                        {!isSupervisor && ownAssignment && <span className="task-assigned-badge">Assigned</span>}
                                                    </div>
                                                    {task.description && <p>{task.description}</p>}
                                                    {task.createdByRole && <small>Created by {creatorName ? `${creatorName} (${formatRole(task.createdByRole)})` : formatRole(task.createdByRole)}</small>}
                                                    {isSupervisor && <small>{taskAssignments.length} active assignment{taskAssignments.length === 1 ? "" : "s"}</small>}
                                                    {!isSupervisor && ownAssignment?.internNote && <small className="task-note-preview">Your note: {ownAssignment.internNote}</small>}
                                                </div>
                                                <div className="task-row-actions">
                                                    {canEdit && (
                                                        <button className="project-action" type="button" onClick={() => startEditing(task)}>Edit</button>
                                                    )}
                                                    <button
                                                        className="project-action"
                                                        type="button"
                                                        aria-expanded={historyTaskId === task.id}
                                                        onClick={() => handleToggleTaskHistory(task)}
                                                    >
                                                        {historyTaskId === task.id ? "Close history" : "History"}
                                                    </button>
                                                    {!isSupervisor && !ownAssignment ? (
                                                        <button className="project-action project-action-primary" type="button" disabled={Boolean(busyAction)}
                                                            onClick={() => handleJoinTask(task)}>Join task</button>
                                                    ) : <button
                                                        className="project-action project-action-primary"
                                                        type="button"
                                                        aria-expanded={expandedTaskId === task.id}
                                                        onClick={() => {
                                                            clearMessages()
                                                            setEditingTaskId("")
                                                            setHistoryTaskId("")
                                                            setTaskHistory(null)
                                                            setExpandedTaskId((current) => current === task.id ? "" : task.id)
                                                        }}
                                                    >
                                                        {expandedTaskId === task.id
                                                            ? "Close"
                                                            : isSupervisor
                                                                ? "Manage participants"
                                                                : "Record time"}
                                                    </button>}
                                                </div>
                                            </>
                                        )}

                                        {expandedTaskId === task.id && editingTaskId !== task.id && (isSupervisor || ownAssignment) && (
                                            <div className="task-manage-panel">
                                                {isSupervisor ? (
                                                    <SupervisorTaskManager
                                                        task={task}
                                                        interns={activeInterns}
                                                        assignments={taskAssignments}
                                                        busyAction={busyAction}
                                                        onToggleAssignment={handleSupervisorAssignment}
                                                    />
                                                ) : (
                                                    <InternTaskManager
                                                        task={task}
                                                        assignment={ownAssignment}
                                                        busyAction={busyAction}
                                                        draft={drafts[ownAssignment.id] ?? {}}
                                                        onDraftChange={(changes) => updateDraft(ownAssignment.id, changes)}
                                                        onLeave={handleLeaveTask}
                                                        onSaveNote={handleSaveNote}
                                                        onRegisterTime={handleRegisterTime}
                                                    />
                                                )}
                                            </div>
                                        )}

                                        {historyTaskId === task.id && editingTaskId !== task.id && (
                                            <TaskHistoryPanel
                                                history={taskHistory}
                                                isLoading={isHistoryLoading}
                                                error={historyError}
                                                isSupervisor={isSupervisor}
                                                internId={userRole === "INTERN" ? user?.id : null}
                                                onCorrected={() => handleToggleTaskHistory(task, true)}
                                            />
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </>
            )}
        </section>
    )
}

function TaskFields({ title, description, setTitle, setDescription, disabled, prefix }) {
    return (
        <>
            <div className="form-group">
                <label htmlFor={`${prefix}-title`}>Title</label>
                <input id={`${prefix}-title`} value={title} disabled={disabled} onChange={(event) => setTitle(event.target.value)} required />
            </div>
            <div className="form-group">
                <label htmlFor={`${prefix}-description`}>Description</label>
                <textarea id={`${prefix}-description`} value={description} disabled={disabled} onChange={(event) => setDescription(event.target.value)} rows="4" />
            </div>
        </>
    )
}

function TaskHistoryPanel({ history, isLoading, error, isSupervisor, internId, onCorrected }) {
    const [editingEntryId, setEditingEntryId] = useState(null)
    if (isLoading) return <div className="task-history-panel"><p className="task-helper">Loading task history...</p></div>
    if (error) return <div className="task-history-panel"><p className="error-message" role="alert">{error}</p></div>
    if (!history) return null

    const dayGroups = groupTaskEntriesByDate(history.entries)

    return (
        <section className="task-history-panel" aria-label={`History for ${history.task.title}`}>
            <div className="task-history-summary">
                <article>
                    <span>Total time</span>
                    <strong>{formatTaskDuration(history.totalDurationMs)}</strong>
                </article>
                {history.contributors.map((contributor) => (
                    <article key={contributor.internId}>
                        <span>{contributor.internFirstName} {contributor.internLastName}</span>
                        <strong>{formatTaskDuration(contributor.durationMs)}</strong>
                    </article>
                ))}
            </div>

            {history.entries.length === 0 ? (
                <p className="task-empty">No time entries have been recorded for this task.</p>
            ) : (
                <div className="task-history-days">
                    {dayGroups.map((group) => (
                        <section className="task-history-day" key={group.dateKey}>
                            <div className="task-history-day-heading">
                                <h3>{formatTaskDate(group.entries[0].startedAt)}</h3>
                                <p>Daily total: <strong>{formatTaskDuration(group.durationMs)}</strong></p>
                            </div>
                            <div className="task-history-entry-list">
                                {group.entries.map((entry) => (
                                    <article className="task-history-entry" key={entry.id}>
                                        <strong>{entry.internFirstName} {entry.internLastName}</strong>
                                        <div className="task-history-entry-time">
                                            <span>{formatTaskTime(entry.startedAt)}–{entry.endedAt ? formatTaskTime(entry.endedAt) : "In progress"}</span>
                                            {(isSupervisor || entry.internId === internId) && entry.endedAt && (
                                                <button className="project-action" type="button" disabled={Boolean(editingEntryId)}
                                                    onClick={() => setEditingEntryId(entry.id)}>Edit</button>
                                            )}
                                        </div>
                                        <span>{entry.durationMs === null ? "—" : formatTaskDuration(entry.durationMs)}</span>
                                        {editingEntryId === entry.id && <TaskTimeCorrectionForm entry={entry}
                                            onCancel={() => setEditingEntryId(null)} onSaved={() => {
                                                setEditingEntryId(null)
                                                onCorrected()
                                            }} />}
                                    </article>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </section>
    )
}

function groupTaskEntriesByDate(entries) {
    const groups = new Map()

    entries.forEach((entry) => {
        const date = new Date(entry.startedAt)
        const dateKey = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-")

        if (!groups.has(dateKey)) groups.set(dateKey, { dateKey, durationMs: 0, entries: [] })
        const group = groups.get(dateKey)
        group.entries.push(entry)
        if (entry.durationMs !== null) group.durationMs += entry.durationMs
    })

    return Array.from(groups.values())
}

function formatTaskDate(timestamp) {
    return new Date(timestamp).toLocaleDateString([], {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    })
}

function formatTaskTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
}

function formatTaskDuration(durationMs) {
    if (!durationMs) return "0m"
    const totalMinutes = Math.floor(durationMs / 60000)
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60

    if (!hours) return `${minutes}m`
    return minutes ? `${hours}h ${minutes}m` : `${hours}h`
}

function SupervisorTaskManager({ task, interns, assignments, busyAction, onToggleAssignment }) {
    const [showPicker, setShowPicker] = useState(false)
    const [selectedInternId, setSelectedInternId] = useState("")
    const assignedInternIds = new Set(assignments.map((assignment) => assignment.internId))
    const eligibleInterns = interns.filter((intern) =>
        intern.currentProjects.some((project) => project.id === task.projectId) && !assignedInternIds.has(intern.id)
    )
    const selectedIntern = eligibleInterns.find((intern) => intern.id === selectedInternId)

    function closePicker() {
        setShowPicker(false)
        setSelectedInternId("")
    }

    async function handleAssign(event) {
        event.preventDefault()
        if (selectedIntern && await onToggleAssignment(task, selectedIntern)) closePicker()
    }

    return (
        <div>
            <div className="task-assignments-heading">
                <h3>Assignments</h3>
                {!showPicker && (
                    <button className="project-action" type="button" disabled={Boolean(busyAction)}
                        onClick={() => setShowPicker(true)}>Assign intern</button>
                )}
            </div>
            {showPicker && (
                <form className="task-assignment-picker" onSubmit={handleAssign}>
                    {eligibleInterns.length > 0 ? (
                        <>
                            <label className="form-group">
                                Intern
                                <select value={selectedIntern?.id ?? ""} disabled={Boolean(busyAction)}
                                    onChange={(event) => setSelectedInternId(event.target.value)} required>
                                    <option value="">Choose an intern</option>
                                    {eligibleInterns.map((intern) => (
                                        <option key={intern.id} value={intern.id}>{intern.firstName} {intern.lastName}</option>
                                    ))}
                                </select>
                            </label>
                            <button className="project-action project-action-primary"
                                disabled={Boolean(busyAction) || !selectedIntern}>Assign</button>
                        </>
                    ) : <p className="task-helper">No eligible interns to assign.</p>}
                    <button className="project-action" type="button" disabled={Boolean(busyAction)}
                        onClick={closePicker}>Cancel</button>
                </form>
            )}
            {assignments.length === 0 ? <p className="task-helper">No interns assigned to this task.</p> : (
                <ul className="task-intern-list">
                    {assignments.map((assignment) => (
                        <li key={assignment.id}>
                            <div>
                                <strong>{assignment.internFirstName} {assignment.internLastName}</strong>
                                {assignment.internNote && <small>Note: {assignment.internNote}</small>}
                            </div>
                            <button
                                className="project-action"
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => onToggleAssignment(task, null, assignment)}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

function InternTaskManager({
    task,
    assignment,
    busyAction,
    draft,
    onDraftChange,
    onLeave,
    onSaveNote,
    onRegisterTime
}) {
    return (
        <div className="task-intern-manager">
            <div className="task-note-editor">
                <div className="form-group">
                    <label htmlFor={`note-${task.id}`}>My note</label>
                    <textarea id={`note-${task.id}`} value={draft.note ?? assignment.internNote ?? ""} disabled={Boolean(busyAction)}
                        onChange={(event) => onDraftChange({ note: event.target.value })} rows="4" maxLength="2000" />
                </div>
                <button className="project-action" type="button" disabled={Boolean(busyAction)} onClick={() => onSaveNote(assignment)}>Save note</button>
            </div>

            <form className="task-time-inline" onSubmit={(event) => onRegisterTime(event, assignment)}>
                <div className="form-group">
                    <label htmlFor={`start-${task.id}`}>Start</label>
                    <DateTimePicker id={`start-${task.id}`} label="Start" value={draft.startedAt ?? ""} required disabled={Boolean(busyAction)}
                        onChange={(value) => onDraftChange({ startedAt: value })} />
                </div>
                <div className="form-group">
                    <label htmlFor={`end-${task.id}`}>End</label>
                    <DateTimePicker id={`end-${task.id}`} label="End" value={draft.endedAt ?? ""} required disabled={Boolean(busyAction)}
                        onChange={(value) => onDraftChange({ endedAt: value })} />
                </div>
                <button className="project-action project-action-primary" type="submit" disabled={Boolean(busyAction)}>Save time</button>
            </form>

            {assignment.canLeave ? (
                <button className="project-action task-leave-button" type="button" disabled={Boolean(busyAction)} onClick={() => onLeave(task, assignment)}>
                    Remove me from task
                </button>
            ) : (
                <p className="task-helper">Assigned by a Supervisor. Only a Supervisor can remove this assignment.</p>
            )}
        </div>
    )
}

function compareTasks(first, second) {
    return first.title.localeCompare(second.title)
}

function formatRole(role) {
    return role.charAt(0) + role.slice(1).toLowerCase()
}

export default TaskDefinitionPanel
