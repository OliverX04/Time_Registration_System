import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import TaskTimeCorrectionForm from "./TaskTimeCorrectionForm.jsx"
import useUnsavedChanges from "../hooks/useUnsavedChanges.js"
import { parseLocalTime, toCorrectionInput } from "../services/correctionTimes.js"
import { formatTaskDuration } from "../services/taskDuration.js"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { getCurrentUser, getToken } from "../services/authService.js"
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
    const [sessionToken] = useState(getToken)
    const userRole = user?.role
    const isSupervisor = userRole === "SUPERVISOR"
    const [filters, setFilters] = useSearchParams()
    const requestedProject = filters.get("project")
    const requestedTask = isSupervisor ? "" : filters.get("task") || ""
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
    // Keep each editor with its project or task when the user switches lists.
    const [editors, setEditors] = useState({})
    const [drafts, setDrafts] = useState({})
    const [notes, setNotes] = useState({})
    const pendingNotes = Object.values(notes).filter(note => note.status !== "saved")
    const hasTimes = Object.values(drafts).some(draft => draft.start || draft.end)
    useUnsavedChanges(hasTimes || pendingNotes.length > 0 || Object.values(editors).some(hasEdits))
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
    const createKey = `new-${selectedProjectId}`
    const createForm = editors[createKey]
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
            setExpandedTaskId(requestedTask)
            setHistoryTaskId("")
            setTaskHistory(null)
            setIsHistoryLoading(false)
            setHistoryError("")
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
    }, [selectedProjectId, requestedTask])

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
            const task = await createProjectTask(selectedProjectId, createForm.title, createForm.description)
            setTasks((current) => [...current, {
                ...task,
                createdByFirstName: user.firstName,
                createdByLastName: user.lastName,
                createdByRole: userRole
            }].sort(compareTasks))
            closeEditor(createKey)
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

    function openEditor(key, task) {
        const title = task?.title ?? ""
        const description = task?.description ?? ""
        setEditors(current => ({ ...current, [key]: { title, description, original: { title, description } } }))
    }

    function changeEditor(key, changes) {
        setEditors(current => ({ ...current, [key]: { ...current[key], ...changes } }))
    }

    function closeEditor(key) {
        setEditors(current => {
            const next = { ...current }
            delete next[key]
            return next
        })
    }

    function cancelEditor(key) {
        if (!hasEdits(editors[key]) || window.confirm("Discard changes to this task?")) closeEditor(key)
    }

    function startEditing(task) {
        clearMessages()
        openEditor(task.id, task)
        setExpandedTaskId("")
        setHistoryTaskId("")
        setTaskHistory(null)
    }

    async function handleEditTask(event, task) {
        event.preventDefault()
        if (busyAction) return
        clearMessages()
        setBusyAction(`edit-${task.id}`)

        try {
            const { title, description } = editors[task.id]
            const updatedTask = await updateProjectTask(task.projectId, task.id, title, description)
            setTasks((current) => current.map((item) => item.id === task.id ? updatedTask : item).sort(compareTasks))
            closeEditor(task.id)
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
            setHistoryTaskId("")
            setExpandedTaskId(task.id)
            setSuccess("You joined the task.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    async function handleLeaveTask(task, assignment) {
        const draft = drafts[assignment.id]
        const warning = draft?.start || draft?.end ? " Your unsaved time will be lost." : ""
        if (busyAction || !window.confirm(`Leave ${task.title}?${warning}`)) return
        clearMessages()
        setBusyAction(`leave-${assignment.id}`)

        try {
            await leaveTask(assignment.id)
            updateDraft(assignment.id, { start: "", end: "" })
            await refreshAssignments()
            setExpandedTaskId("")
            setSuccess("You left the task.")
        } catch (err) {
            setError(err.message)
        } finally {
            setBusyAction("")
        }
    }

    function editNote(assignment, text) {
        setNotes(current => ({
            ...current,
            [assignment.id]: {
                id: assignment.id, title: assignment.taskTitle, text,
                status: current[assignment.id]?.status === "saving" ? "saving" : "waiting"
            }
        }))
    }

    function updateNote(id, change) {
        setNotes(current => ({ ...current, [id]: change(current[id]) }))
    }

    function checkSession() {
        if (!sessionToken || getToken() !== sessionToken || getCurrentUser()?.id !== user.id) {
            throw new Error("Your sign-in changed. Sign in again before editing.")
        }
    }

    async function saveNote({ id, text }) {
        updateNote(id, note => ({ ...note, status: "saving" }))
        try {
            checkSession()
            const saved = await updateTaskNote(id, text)
            refreshId.current += 1
            setAssignments(current => current.map(item => item.id === id ? { ...item, internNote: saved.internNote } : item))
            // A later edit must wait for this write before sending its own request.
            updateNote(id, note => note.text === text
                ? { id, text, stored: saved.internNote, status: "saved" }
                : { ...note, status: "waiting" })
        } catch (err) {
            updateNote(id, note => ({ ...note, status: "error", error: err.message }))
        }
    }

    function retryNote(id) {
        updateNote(id, note => ({ ...note, status: "waiting" }))
    }

    async function handleRegisterTime(event, assignment, start, end) {
        event.preventDefault()
        if (busyAction || !start || !end || end <= start) return
        clearMessages()
        setBusyAction(`time-${assignment.id}`)
        updateDraft(assignment.id, { error: "", saved: "" })
        try {
            checkSession()
            await createTaskTimeEntry(assignment.id, start, end)
            const duration = formatTaskDuration(Date.parse(end) - Date.parse(start))
            updateDraft(assignment.id, { date: undefined, start: "", end: "", endDate: "", overnight: false, saved: `Saved ${duration}.` })
        } catch (err) {
            updateDraft(assignment.id, { error: Object.values(err.fieldErrors ?? {}).join(" ") || err.message })
        } finally {
            setBusyAction("")
        }
    }

    if (isLoading) return <p className="task-helper">Loading tasks...</p>

    return (
        <section className="task-workspace">
            {pendingNotes.map(note => (
                <NoteSave key={note.id} note={note} save={saveNote} retry={retryNote}
                    visible={visibleTasks.some(task => task.id === expandedTaskId &&
                        assignments.some(item => item.id === note.id && item.taskId === task.id))} />
            ))}
            {requestedTask && selectedProject && !loadingTasks && !assignments.some(item => item.taskId === requestedTask) && (
                <p role="status">This task is no longer assigned to you.</p>
            )}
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
                                next.delete("task")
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
                        disabled={Boolean(busyAction)}
                        onClick={() => createForm ? cancelEditor(createKey) : openEditor(createKey)}
                    >
                        {createForm ? "Cancel" : "Create task"}
                    </button>

                    {createForm && (
                        <form className="task-inline-form" onSubmit={handleCreateTask}>
                            <TaskFields
                                title={createForm.title}
                                description={createForm.description}
                                setTitle={title => changeEditor(createKey, { title })}
                                setDescription={description => changeEditor(createKey, { description })}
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
                                const editForm = editors[task.id]
                                const taskAssignments = assignments.filter((assignment) => assignment.taskId === task.id)
                                const ownAssignment = isSupervisor ? null : taskAssignments[0]
                                const canEdit = isSupervisor || task.createdByRole === "INTERN"
                                const creatorName = [task.createdByFirstName, task.createdByLastName].filter(Boolean).join(" ")

                                return (
                                    <li className="task-workspace-row" key={task.id}
                                        ref={task.id === createdTaskId ? createdRow : null} tabIndex={-1}>
                                        {editForm ? (
                                            <form className="task-inline-form" onSubmit={(event) => handleEditTask(event, task)}>
                                                <TaskFields
                                                    title={editForm.title}
                                                    description={editForm.description}
                                                    setTitle={title => changeEditor(task.id, { title })}
                                                    setDescription={description => changeEditor(task.id, { description })}
                                                    disabled={Boolean(busyAction)}
                                                    prefix={`edit-${task.id}`}
                                                />
                                                <div className="task-row-actions">
                                                    <button className="project-action project-action-primary" type="submit" disabled={Boolean(busyAction)}>Save</button>
                                                    <button className="project-action" type="button" disabled={Boolean(busyAction)} onClick={() => cancelEditor(task.id)}>Cancel</button>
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

                                        {expandedTaskId === task.id && !editForm && (isSupervisor || ownAssignment) && (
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
                                                        onDraftChange={(changes) => updateDraft(ownAssignment.id, { ...changes, saved: "", error: "" })}
                                                        note={notes[ownAssignment.id]}
                                                        onNoteChange={editNote}
                                                        onRetry={retryNote}
                                                        onLeave={handleLeaveTask}
                                                        onRegisterTime={handleRegisterTime}
                                                    />
                                                )}
                                            </div>
                                        )}

                                        {historyTaskId === task.id && !editForm && (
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

function hasEdits(form) {
    return form.title !== form.original.title || form.description !== form.original.description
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
    return new Date(timestamp).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    })
}

function formatTaskTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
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

// Keep the save timer mounted when the Intern opens another task or project.
function NoteSave({ note, save, retry, visible }) {
    const send = useEffectEvent(() => save(note))
    useEffect(() => {
        if (note.status !== "waiting") return
        const timer = setTimeout(send, 700)
        return () => clearTimeout(timer)
    }, [note])

    if (visible || note.status !== "error") return null
    return (
        <div role="alert" className="error-message">
            <strong>Unsaved note for {note.title}</strong>
            <p>{note.text}</p>
            <NoteStatus note={note} retry={retry} />
        </div>
    )
}

function NoteStatus({ note, retry }) {
    if (!note) return null
    if (note.status === "error") return (
        <span role="alert">
            Could not save the note. {note.error}{" "}
            <button className="project-action" type="button" onClick={() => retry(note.id)}>Retry</button>
        </span>
    )
    return <span role="status">{note.status === "saved" ? "Saved" : "Saving..."}</span>
}

function clockTime(value = "") {
    return value.replace(/^(\d{1,2})(\d{2})$/, "$1:$2").replace(/^(\d):/, "0$1:")
}

function InternTaskManager({
    task, assignment, busyAction, draft, onDraftChange, onLeave, note, onNoteChange, onRetry, onRegisterTime
}) {
    const today = toCorrectionInput(new Date()).slice(0, 10)
    const date = draft.date ?? today
    const endDate = draft.overnight ? draft.endDate : date
    const start = parseLocalTime(date, clockTime(draft.start))
    const end = parseLocalTime(endDate, clockTime(draft.end))
    const valid = start && end && end > start
    const busy = Boolean(busyAction)
    function formatInput(field, value) {
        const formatted = clockTime(value)
        if (formatted !== value) onDraftChange({ [field]: formatted })
    }

    const notePending = note && note.status !== "saved"
    // Keep trailing spaces while typing, even though the server trims the saved note.
    const noteText = notePending || note?.stored === assignment.internNote ? note?.text : assignment.internNote

    return (
        <div className="task-intern-manager">
            <form className="task-time-inline" onSubmit={event => onRegisterTime(event, assignment, start, end)}>
                <label className="form-group">
                    Date
                    <input type="date" value={date} required disabled={busy}
                        onChange={event => onDraftChange({ date: event.target.value })} />
                </label>
                <label className="form-group">
                    Start (24h)
                    <input autoFocus type="text" value={draft.start ?? ""} placeholder="09:00" maxLength={5} inputMode="numeric"
                        onBlur={event => formatInput("start", event.target.value)}
                        required disabled={busy} onChange={event => onDraftChange({ date, start: event.target.value })} />
                </label>
                <label className="form-group">
                    End (24h)
                    <input type="text" value={draft.end ?? ""} placeholder="11:30" maxLength={5} inputMode="numeric"
                        onBlur={event => formatInput("end", event.target.value)}
                        required disabled={busy} onChange={event => onDraftChange({ date, end: event.target.value })} />
                </label>
                <label className="task-other-day">
                    <input type="checkbox" checked={Boolean(draft.overnight)} disabled={busy}
                        onChange={event => onDraftChange({ overnight: event.target.checked, endDate: draft.endDate || date })} />
                    Ends on another day
                </label>
                {draft.overnight && (
                    <label className="form-group">
                        End date
                        <input type="date" value={endDate} min={date} required disabled={busy}
                            onChange={event => onDraftChange({ endDate: event.target.value })} />
                    </label>
                )}
                <div className="task-save-row">
                    <button className="project-action project-action-primary" type="submit" disabled={busy || !valid}>
                        {busyAction === `time-${assignment.id}` ? "Saving..." : "Save time"}
                    </button>
                    <output>{valid ? formatTaskDuration(Date.parse(end) - Date.parse(start))
                        : start && end ? "End must be after start."
                        : draft.start && draft.end ? "Enter valid dates and times, for example 09:30." : ""}</output>
                    {draft.saved && <span role="status">{draft.saved}</span>}
                    {draft.error && <span className="error-message" role="alert">{draft.error}</span>}
                </div>
            </form>

            <div className="task-note-editor">
                <label htmlFor={`note-${task.id}`}>Task note</label>
                <small>Saved automatically and visible to Supervisors. This note applies to the whole assignment.</small>
                <textarea id={`note-${task.id}`} value={noteText ?? ""}
                    onChange={event => onNoteChange(assignment, event.target.value)} rows="2" maxLength="2000" />
                <NoteStatus note={note} retry={onRetry} />
            </div>

            <details className="task-assignment-details">
                <summary>Assignment details</summary>
                {assignment.canLeave ? (
                    <button className="project-action task-leave-button" type="button" disabled={busy || notePending}
                        onClick={() => onLeave(task, assignment)}>Leave task</button>
                ) : (
                    <p className="task-helper">Only a Supervisor can remove this assignment.</p>
                )}
            </details>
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
