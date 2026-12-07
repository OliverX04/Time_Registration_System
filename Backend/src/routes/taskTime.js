import express from "express"
import db from "../database/db.js"
import { requireAuth } from "../security/requireAuth.js"
import { copenhagenDate } from "../validation/internshipDates.js"

export const taskTimeRouter = express.Router()

taskTimeRouter.use(requireAuth)

taskTimeRouter.get("/assignments", requireIntern, (req, res) => {
    res.send({ assignments: findActiveAssignments(req.user.id) })
})

taskTimeRouter.post("/assignments", requireIntern, (req, res) => {
    const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : ""

    if (!taskId) {
        return res.status(400).send({
            error: "Please choose a task.",
            fieldErrors: { taskId: "Task is required." }
        })
    }

    const result = db.transaction(() => {
        const memberships = db.prepare(`
            SELECT internship.id AS internshipId, project_assignment.project_id AS projectId
            FROM internship
            JOIN project_assignment
                ON project_assignment.internship_id = internship.id
                AND project_assignment.ended_at IS NULL
            JOIN project
                ON project.id = project_assignment.project_id
                AND project.archived_at IS NULL
            WHERE internship.intern_id = ? AND internship.ended_at IS NULL
        `).all(req.user.id)

        if (!memberships.length) {
            return { status: 409, body: { error: "You need an active project before joining a task." } }
        }

        const task = db.prepare("SELECT project_id FROM task WHERE id = ?").get(taskId)
        const membership = memberships.find(row => row.projectId === task?.project_id)

        if (!membership) {
            return { status: 404, body: { error: "Task not found in your assigned projects." } }
        }

        const existing = db.prepare(`
            SELECT id
            FROM task_assignment
            WHERE internship_id = ? AND task_id = ? AND ended_at IS NULL
        `).get(membership.internshipId, taskId)

        if (existing) {
            return { status: 200, body: { assignment: findActiveAssignmentDetails(existing.id, req.user.id) } }
        }

        const insert = db.prepare(`
            INSERT INTO task_assignment (internship_id, task_id, assigned_by_user_id, assigned_at)
            VALUES (?, ?, ?, ?)
        `).run(membership.internshipId, taskId, req.user.id, new Date().toISOString())
        const { id } = db.prepare("SELECT id FROM task_assignment WHERE rowid = ?").get(insert.lastInsertRowid)

        return { status: 201, body: { assignment: findActiveAssignmentDetails(id, req.user.id) } }
    }).immediate()

    res.status(result.status).send(result.body)
})

taskTimeRouter.patch("/assignments/:assignmentId/note", requireIntern, (req, res) => {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : null

    if (note === null || note.length > 2000) {
        return res.status(400).send({
            error: "Please correct the task note.",
            fieldErrors: { note: "Task note must be text with at most 2000 characters." }
        })
    }

    const assignment = findActiveAssignmentDetails(req.params.assignmentId, req.user.id)

    if (!assignment) {
        return res.status(404).send({ error: "Active task assignment not found." })
    }

    db.prepare("UPDATE task_assignment SET intern_note = ? WHERE id = ?").run(note, assignment.id)
    res.send({ assignment: findActiveAssignmentDetails(assignment.id, req.user.id) })
})

taskTimeRouter.post("/assignments/:assignmentId/end", requireIntern, (req, res) => {
    const assignment = findActiveAssignmentDetails(req.params.assignmentId, req.user.id)

    if (!assignment) {
        return res.status(404).send({ error: "Active task assignment not found." })
    }

    if (!assignment.canLeave) {
        return res.status(403).send({ error: "Only a Supervisor can remove this assignment." })
    }

    const endedAt = new Date().toISOString()
    db.prepare("UPDATE task_assignment SET ended_at = ? WHERE id = ?").run(endedAt, assignment.id)

    res.send({ assignment: { ...assignment, endedAt } })
})

taskTimeRouter.post("/entries", requireIntern, (req, res) => {
    const { values, fieldErrors } = validateEntry(req.body)

    if (Object.keys(fieldErrors).length) {
        return res.status(400).send({ error: "Please correct the task time fields.", fieldErrors })
    }

    const result = db.transaction(() => {
        const assignment = findActiveAssignment(values.taskAssignmentId, req.user.id)

        if (!assignment) {
            return { status: 404, body: { error: "Active task assignment not found." } }
        }

        const conflict = checkEntryInterval(assignment, values)
        if (conflict) return conflict

        const insert = db.prepare(`
            INSERT INTO task_time_entry (task_assignment_id, started_at, ended_at)
            VALUES (?, ?, ?)
        `).run(assignment.id, values.startedAt, values.endedAt)
        const { id } = db.prepare("SELECT id FROM task_time_entry WHERE rowid = ?").get(insert.lastInsertRowid)

        return { status: 201, body: { entry: findEntry(id) } }
    }).immediate()

    res.status(result.status).send(result.body)
})

taskTimeRouter.put("/management/entries/:entryId", requireSupervisor, updateTaskTimeEntry)
taskTimeRouter.put("/entries/:entryId", updateTaskTimeEntry)

function updateTaskTimeEntry(req, res) {
    if (typeof req.user?.id !== "string") {
        return res.status(401).send({ error: "Unauthorized" })
    }
    const account = db.prepare("SELECT id, role, is_enabled FROM user_account WHERE id = ?").get(req.user.id)
    if (!account) return res.status(401).send({ error: "Unauthorized" })
    if (!account.is_enabled || (account.role !== "INTERN" && account.role !== "SUPERVISOR")) {
        return res.status(403).send({ error: "Only enabled Interns and Supervisors can edit task time." })
    }

    const { values, fieldErrors } = validateEntry(req.body, false)
    if (Object.keys(fieldErrors).length) {
        return res.status(400).send({ error: "Please correct the task time fields.", fieldErrors })
    }

    const result = db.transaction(() => {
        const entry = db.prepare(`
            SELECT e.id, e.started_at AS startedAt, e.ended_at AS endedAt,
                i.intern_id AS internId, t.project_id AS projectId,
                i.started_at AS internshipStartedAt, i.ended_at AS internshipEndedAt
            FROM task_time_entry e
            JOIN task_assignment a ON a.id = e.task_assignment_id
            JOIN internship i ON i.id = a.internship_id
            JOIN task t ON t.id = a.task_id
            WHERE e.id = ?
        `).get(req.params.entryId)
        if (!entry || (account.role === "INTERN"
            && (account.id !== entry.internId || !canInternViewTaskHistory(account.id, entry)))) {
            return { status: 404, body: { error: "Task time entry not found." } }
        }
        if (!entry.endedAt) return { status: 409, body: { error: "Only completed time entries can be corrected." } }
        if (entry.startedAt !== req.body.expectedStartedAt || entry.endedAt !== req.body.expectedEndedAt) {
            return { status: 409, body: { error: "This time entry changed. Reopen task history before editing." } }
        }
        const conflict = checkEntryInterval(entry, values, entry.id)
        if (conflict) return conflict

        db.prepare("UPDATE task_time_entry SET started_at = ?, ended_at = ? WHERE id = ?")
            .run(values.startedAt, values.endedAt, entry.id)
        return { status: 200, body: { entry: findEntry(entry.id) } }
    }).immediate()

    res.status(result.status).send(result.body)
}

taskTimeRouter.get("/tasks/:taskId/history", (req, res) => {
    if (typeof req.user?.id !== "string") {
        return res.status(401).send({ error: "Unauthorized" })
    }

    const account = db.prepare("SELECT id, role, is_enabled FROM user_account WHERE id = ?").get(req.user.id)

    if (!account) {
        return res.status(401).send({ error: "Unauthorized" })
    }

    if (!account.is_enabled) {
        return res.status(403).send({ error: "Account is disabled." })
    }

    const task = db.prepare(`
        SELECT task.id, task.title, task.project_id AS projectId, project.name AS projectName
        FROM task
        JOIN project ON project.id = task.project_id
        WHERE task.id = ?
    `).get(req.params.taskId)

    if (!task) {
        return res.status(404).send({ error: "Task not found." })
    }

    if (account.role === "INTERN" && !canInternViewTaskHistory(account.id, task)) {
        return res.status(404).send({ error: "Task not found." })
    }

    if (account.role !== "INTERN" && account.role !== "SUPERVISOR") {
        return res.status(403).send({ error: "Only Interns and Supervisors can view task history." })
    }

    const entries = db.prepare(`
        SELECT
            task_time_entry.id,
            internship.intern_id AS internId,
            user_account.first_name AS internFirstName,
            user_account.last_name AS internLastName,
            task_time_entry.started_at AS startedAt,
            task_time_entry.ended_at AS endedAt
        FROM task_time_entry
        JOIN task_assignment ON task_assignment.id = task_time_entry.task_assignment_id
        JOIN internship ON internship.id = task_assignment.internship_id
        JOIN user_account ON user_account.id = internship.intern_id
        WHERE task_assignment.task_id = ?
        ORDER BY task_time_entry.started_at DESC, task_time_entry.id
    `).all(task.id).map((entry) => ({
        ...entry,
        durationMs: entry.endedAt
            ? Math.max(0, Date.parse(entry.endedAt) - Date.parse(entry.startedAt))
            : null
    }))

    const contributorTotals = new Map()
    let totalDurationMs = 0

    for (const entry of entries) {
        if (!contributorTotals.has(entry.internId)) {
            contributorTotals.set(entry.internId, {
                internId: entry.internId,
                internFirstName: entry.internFirstName,
                internLastName: entry.internLastName,
                durationMs: 0
            })
        }

        if (entry.durationMs !== null) {
            contributorTotals.get(entry.internId).durationMs += entry.durationMs
            totalDurationMs += entry.durationMs
        }
    }

    res.send({
        task: { id: task.id, title: task.title, projectId: task.projectId, projectName: task.projectName },
        totalDurationMs,
        contributors: Array.from(contributorTotals.values()).sort((first, second) =>
            first.internFirstName.localeCompare(second.internFirstName)
                || first.internLastName.localeCompare(second.internLastName)
                || first.internId.localeCompare(second.internId)
        ),
        entries
    })
})

taskTimeRouter.get("/management/assignments", requireSupervisor, (req, res) => {
    res.send({ assignments: findManagedAssignments() })
})

taskTimeRouter.post("/management/assignments", requireSupervisor, (req, res) => {
    const internId = typeof req.body?.internId === "string" ? req.body.internId.trim() : ""
    const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : ""
    const fieldErrors = {}

    if (!internId) fieldErrors.internId = "Intern is required."
    if (!taskId) fieldErrors.taskId = "Task is required."

    if (Object.keys(fieldErrors).length) {
        return res.status(400).send({ error: "Please choose an Intern and task.", fieldErrors })
    }

    const result = db.transaction(() => {
        const internship = db.prepare(`
            SELECT internship.id
            FROM internship
            JOIN user_account ON user_account.id = internship.intern_id
            WHERE internship.intern_id = ?
                AND internship.ended_at IS NULL
                AND user_account.role = 'INTERN'
                AND user_account.is_enabled = 1
        `).get(internId)

        if (!internship) {
            return { status: 404, body: { error: "Active Intern not found." } }
        }

        const task = db.prepare(`
            SELECT task.id, task.project_id AS projectId
            FROM task
            JOIN project ON project.id = task.project_id
            WHERE task.id = ? AND project.archived_at IS NULL
        `).get(taskId)

        if (!task) {
            return { status: 404, body: { error: "Active task not found." } }
        }

        const activeProjectAssignment = db.prepare(`
            SELECT id FROM project_assignment
            WHERE internship_id = ? AND project_id = ? AND ended_at IS NULL
        `).get(internship.id, task.projectId)

        if (!activeProjectAssignment) {
            return {
                status: 409,
                body: { error: "Assign the Intern to this project before assigning the task." }
            }
        }

        const assignedAt = new Date().toISOString()

        const existingAssignment = db.prepare(`
            SELECT id
            FROM task_assignment
            WHERE internship_id = ? AND task_id = ? AND ended_at IS NULL
        `).get(internship.id, task.id)

        if (existingAssignment) {
            return {
                status: 200,
                body: { assignment: findManagedAssignment(existingAssignment.id) }
            }
        }

        const insert = db.prepare(`
            INSERT INTO task_assignment (internship_id, task_id, assigned_by_user_id, assigned_at)
            VALUES (?, ?, ?, ?)
        `).run(internship.id, task.id, req.user.id, assignedAt)
        const { id } = db.prepare("SELECT id FROM task_assignment WHERE rowid = ?").get(insert.lastInsertRowid)

        return { status: 201, body: { assignment: findManagedAssignment(id) } }
    }).immediate()

    res.status(result.status).send(result.body)
})

taskTimeRouter.post("/management/assignments/:assignmentId/end", requireSupervisor, (req, res) => {
    const assignment = findManagedAssignment(req.params.assignmentId)

    if (!assignment) {
        return res.status(404).send({ error: "Active task assignment not found." })
    }

    const endedAt = new Date().toISOString()
    db.prepare("UPDATE task_assignment SET ended_at = ? WHERE id = ?").run(endedAt, assignment.id)

    res.send({ assignment: { ...assignment, endedAt } })
})

function requireIntern(req, res, next) {
    if (typeof req.user?.id !== "string") {
        return res.status(401).send({ error: "Unauthorized" })
    }

    const account = db.prepare("SELECT id, role, is_enabled FROM user_account WHERE id = ?").get(req.user.id)

    if (!account) {
        return res.status(401).send({ error: "Unauthorized" })
    }

    if (!account.is_enabled) {
        return res.status(403).send({ error: "Account is disabled." })
    }

    if (account.role !== "INTERN") {
        return res.status(403).send({ error: "Only Interns can register task time." })
    }

    req.user = { ...req.user, role: account.role }
    next()
}

function requireSupervisor(req, res, next) {
    if (typeof req.user?.id !== "string") {
        return res.status(401).send({ error: "Unauthorized" })
    }

    const account = db.prepare("SELECT id, role, is_enabled FROM user_account WHERE id = ?").get(req.user.id)

    if (!account) {
        return res.status(401).send({ error: "Unauthorized" })
    }

    if (!account.is_enabled || account.role !== "SUPERVISOR") {
        return res.status(403).send({ error: "Only enabled Supervisors can perform this action." })
    }

    req.user = { ...req.user, role: account.role }
    next()
}

function validateEntry(body, requireAssignment = true) {
    const fieldErrors = {}

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { values: {}, fieldErrors: { body: "Request body must be an object." } }
    }

    const taskAssignmentId = typeof body.taskAssignmentId === "string" ? body.taskAssignmentId.trim() : ""
    const startedTime = typeof body.startedAt === "string" ? Date.parse(body.startedAt) : Number.NaN
    const endedTime = typeof body.endedAt === "string" ? Date.parse(body.endedAt) : Number.NaN

    if (requireAssignment && !taskAssignmentId) {
        fieldErrors.taskAssignmentId = "Task assignment is required."
    }

    if (!Number.isFinite(startedTime)) {
        fieldErrors.startedAt = "Start time must be a valid timestamp."
    }

    if (!Number.isFinite(endedTime)) {
        fieldErrors.endedAt = "End time must be a valid timestamp."
    }

    if (Number.isFinite(startedTime) && Number.isFinite(endedTime)) {
        if (endedTime <= startedTime) {
            fieldErrors.endedAt = "End time must be after start time."
        } else if (endedTime > Date.now()) {
            fieldErrors.endedAt = "End time cannot be in the future."
        }
    }

    return {
        values: {
            taskAssignmentId,
            startedAt: Number.isFinite(startedTime) ? new Date(startedTime).toISOString() : null,
            endedAt: Number.isFinite(endedTime) ? new Date(endedTime).toISOString() : null
        },
        fieldErrors
    }
}

function findActiveAssignments(userId) {
    return db.prepare(`
        SELECT
            task_assignment.id,
            task.id AS taskId,
            task.title AS taskTitle,
            project.id AS projectId,
            project.name AS projectName,
            task_assignment.assigned_at AS assignedAt,
            task_assignment.intern_note AS internNote,
            (SELECT MAX(entry.ended_at) FROM task_time_entry entry
                WHERE entry.task_assignment_id = task_assignment.id) AS lastWorkedAt,
            task_assignment.assigned_by_user_id AS assignedByUserId,
            CASE
                WHEN task_assignment.assigned_by_user_id = internship.intern_id THEN 1
                ELSE 0
            END AS canLeave
        FROM task_assignment
        JOIN internship ON internship.id = task_assignment.internship_id
        JOIN task ON task.id = task_assignment.task_id
        JOIN project ON project.id = task.project_id
        WHERE internship.intern_id = ?
            AND internship.ended_at IS NULL
            AND task_assignment.ended_at IS NULL
            AND project.archived_at IS NULL
            AND EXISTS (
                SELECT 1
                FROM project_assignment
                WHERE project_assignment.internship_id = internship.id
                    AND project_assignment.project_id = project.id
                    AND project_assignment.ended_at IS NULL
            )
        ORDER BY project.name, task.title, task_assignment.id
    `).all(userId).map((assignment) => ({
        ...assignment,
        canLeave: Boolean(assignment.canLeave)
    }))
}

function findActiveAssignmentDetails(assignmentId, userId) {
    return findActiveAssignments(userId).find((assignment) => assignment.id === assignmentId)
}

function findActiveAssignment(assignmentId, userId) {
    return db.prepare(`
        SELECT task_assignment.id, internship.intern_id AS internId,
            internship.started_at AS internshipStartedAt, internship.ended_at AS internshipEndedAt
        FROM task_assignment
        JOIN internship ON internship.id = task_assignment.internship_id
        JOIN task ON task.id = task_assignment.task_id
        JOIN project ON project.id = task.project_id
        WHERE task_assignment.id = ?
            AND internship.intern_id = ?
            AND internship.ended_at IS NULL
            AND task_assignment.ended_at IS NULL
            AND project.archived_at IS NULL
            AND EXISTS (
                SELECT 1
                FROM project_assignment
                WHERE project_assignment.internship_id = internship.id
                    AND project_assignment.project_id = project.id
                    AND project_assignment.ended_at IS NULL
            )
    `).get(assignmentId, userId)
}

function checkEntryInterval(context, values, excludedEntryId = "") {
    const fieldErrors = {}
    if (copenhagenDate(values.startedAt) < copenhagenDate(context.internshipStartedAt)) {
        fieldErrors.startedAt = "Start time cannot be before the internship start date."
    }
    if (context.internshipEndedAt && Date.parse(values.endedAt) > Date.parse(context.internshipEndedAt)) {
        fieldErrors.endedAt = "End time cannot be after the internship ended."
    }
    if (Object.keys(fieldErrors).length) {
        return { status: 400, body: { error: "Task time must fall within the internship dates.", fieldErrors } }
    }
    if (findOverlappingEntry(context.internId, values.startedAt, values.endedAt, excludedEntryId)) {
        return { status: 409, body: { error: "Task time cannot overlap another entry." } }
    }
    return null
}

function findOverlappingEntry(userId, startedAt, endedAt, excludedEntryId = "") {
    return db.prepare(`
        SELECT task_time_entry.id
        FROM task_time_entry
        JOIN task_assignment ON task_assignment.id = task_time_entry.task_assignment_id
        JOIN internship ON internship.id = task_assignment.internship_id
        WHERE internship.intern_id = ?
            AND task_time_entry.id != ?
            AND julianday(task_time_entry.started_at) < julianday(?)
            AND (
                task_time_entry.ended_at IS NULL
                OR julianday(task_time_entry.ended_at) > julianday(?)
            )
        LIMIT 1
    `).get(userId, excludedEntryId, endedAt, startedAt)
}

function findEntry(entryId) {
    return db.prepare(`
        SELECT
            task_time_entry.id,
            task_time_entry.task_assignment_id AS taskAssignmentId,
            task.id AS taskId,
            task.title AS taskTitle,
            project.id AS projectId,
            project.name AS projectName,
            task_time_entry.started_at AS startedAt,
            task_time_entry.ended_at AS endedAt
        FROM task_time_entry
        JOIN task_assignment ON task_assignment.id = task_time_entry.task_assignment_id
        JOIN task ON task.id = task_assignment.task_id
        JOIN project ON project.id = task.project_id
        WHERE task_time_entry.id = ?
    `).get(entryId)
}

function canInternViewTaskHistory(userId, task) {
    return Boolean(db.prepare(`
        SELECT 1
        FROM internship
        JOIN project_assignment ON project_assignment.internship_id = internship.id
        WHERE internship.intern_id = ?
            AND internship.ended_at IS NULL
            AND project_assignment.project_id = ?
            AND project_assignment.ended_at IS NULL
            AND EXISTS (
                SELECT 1 FROM project
                WHERE project.id = project_assignment.project_id
                    AND project.archived_at IS NULL
            )
    `).get(userId, task.projectId))
}

function findManagedAssignments() {
    return db.prepare(`
        SELECT
            task_assignment.id,
            internship.intern_id AS internId,
            user_account.first_name AS internFirstName,
            user_account.last_name AS internLastName,
            project.id AS projectId,
            project.name AS projectName,
            task.id AS taskId,
            task.title AS taskTitle,
            task_assignment.assigned_at AS assignedAt,
            task_assignment.intern_note AS internNote,
            task_assignment.assigned_by_user_id AS assignedByUserId
        FROM task_assignment
        JOIN internship ON internship.id = task_assignment.internship_id
        JOIN user_account ON user_account.id = internship.intern_id
        JOIN task ON task.id = task_assignment.task_id
        JOIN project ON project.id = task.project_id
        WHERE task_assignment.ended_at IS NULL
            AND internship.ended_at IS NULL
            AND project.archived_at IS NULL
        ORDER BY user_account.first_name, user_account.last_name, project.name, task.title
    `).all()
}

function findManagedAssignment(assignmentId) {
    return db.prepare(`
        SELECT
            task_assignment.id,
            internship.intern_id AS internId,
            user_account.first_name AS internFirstName,
            user_account.last_name AS internLastName,
            project.id AS projectId,
            project.name AS projectName,
            task.id AS taskId,
            task.title AS taskTitle,
            task_assignment.assigned_at AS assignedAt,
            task_assignment.intern_note AS internNote,
            task_assignment.assigned_by_user_id AS assignedByUserId
        FROM task_assignment
        JOIN internship ON internship.id = task_assignment.internship_id
        JOIN user_account ON user_account.id = internship.intern_id
        JOIN task ON task.id = task_assignment.task_id
        JOIN project ON project.id = task.project_id
        WHERE task_assignment.id = ? AND task_assignment.ended_at IS NULL
    `).get(assignmentId)
}
