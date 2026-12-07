import { notifyActivation } from "../services/emailService.js"
import { trackDatabaseWork } from "../database/pendingWork.js"
import express from "express"
import db from "../database/db.js"
import { revokeAccountAccess } from "../security/accountPassword.js"
import { requireAuth } from "../security/requireAuth.js"
import { copenhagenDate, parseStartDate } from "../validation/internshipDates.js"

export const internshipsRouter = express.Router()

internshipsRouter.use(requireAuth)

internshipsRouter.get("/me/status", (req, res) => {
    const account = db.prepare(`
        SELECT role, is_enabled
        FROM user_account
        WHERE id = ?
    `).get(req.user.id)

    if (!account) {
        return res.status(401).send({
            error: "Account not found."
        })
    }

    res.send({
        role: account.role,
        isEnabled: Boolean(account.is_enabled)
    })
})

function requireSupervisor(req, res, next) {
    if (typeof req.user?.id !== "string") {
        return res.status(401).send({ error: "Unauthorized" })
    }
    const user = db.prepare(
        "SELECT role, is_enabled FROM user_account WHERE id = ?"
    ).get(req.user.id)

    if (!user || !user.is_enabled || user.role !== "SUPERVISOR") {
        return res.status(403).send({
            error: "Only active Supervisors can manage internships."
        })
    }

    next()
}

internshipsRouter.get("/summary", requireSupervisor, (req, res) => {
    const counts = db.prepare(`
        SELECT
            (SELECT COUNT(*) FROM user_account u
             WHERE u.role = 'INTERN' AND NOT EXISTS (
                 SELECT 1 FROM internship i WHERE i.intern_id = u.id
             )) AS awaitingActivation,
            (SELECT COUNT(*) FROM attendance_correction_request WHERE status = 'PENDING') AS pendingCorrections
    `).get()
    res.send(counts)
})

// Adding a project leaves the Intern's other project assignments active.
internshipsRouter.put("/:internId/project-assignment", requireSupervisor, (req, res) => {
    const projectId = typeof req.body?.projectId === "string" ? req.body.projectId.trim() : ""
    if (!projectId) {
        return res.status(400).send({ error: "Please choose a project." })
    }

    const result = updateMembership(req.params.internId, projectId, addProject)
    res.status(result.status).send(result.body)
})

internshipsRouter.post("/:internId/project-assignment/end", requireSupervisor, (req, res) => {
    const projectId = typeof req.body?.projectId === "string" ? req.body.projectId.trim() : ""
    if (req.body !== undefined && !projectId && (Array.isArray(req.body) || Object.keys(req.body ?? {}).length > 0)) {
        return res.status(400).send({ error: "Please choose a project to end." })
    }
    const result = updateMembership(req.params.internId, projectId, endProject)
    res.status(result.status).send(result.body)
})

internshipsRouter.patch("/:internId/statistics-settings", requireSupervisor, (req, res) => {
    const expectedWeeklyHours = req.body?.expectedWeeklyHours
    const workingDays = req.body?.workingDays
    const validHours = typeof expectedWeeklyHours === "number"
        && Number.isFinite(expectedWeeklyHours) && expectedWeeklyHours > 0 && expectedWeeklyHours <= 168
    const validWorkingDays = Array.isArray(workingDays)
        && workingDays.length > 0
        && workingDays.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)
        && new Set(workingDays).size === workingDays.length

    if (!validHours || !validWorkingDays) {
        return res.status(400).send({
            error: "Enter expected weekly hours from 0.01 to 168 and choose at least one working day."
        })
    }

    const intern = db.prepare("SELECT id FROM user_account WHERE id = ? AND role = 'INTERN'").get(req.params.internId)
    if (!intern) return res.status(404).send({ error: "Intern not found." })

    db.prepare(`
        UPDATE user_account
        SET expected_weekly_hours = ?, working_days = ?
        WHERE id = ?
    `).run(expectedWeeklyHours, JSON.stringify([...workingDays].sort((a, b) => a - b)), intern.id)

    const settings = db.prepare(`
        SELECT expected_weekly_hours AS expectedWeeklyHours, working_days AS workingDays
        FROM user_account WHERE id = ?
    `).get(intern.id)
    res.send({
        expectedWeeklyHours: settings.expectedWeeklyHours,
        workingDays: JSON.parse(settings.workingDays)
    })
})

function updateMembership(internId, projectId, update) {
    return db.transaction(() => {
        const intern = db.prepare("SELECT role, is_enabled FROM user_account WHERE id = ?").get(internId)
        if (!intern || intern.role !== "INTERN") {
            return { status: 404, body: { error: "Intern not found." } }
        }
        const internships = db.prepare("SELECT id FROM internship WHERE intern_id = ? AND ended_at IS NULL").all(internId)
        if (!intern.is_enabled || internships.length !== 1) {
            return { status: 409, body: { error: "Intern must have exactly one active internship and an enabled account." } }
        }
        return update(internships[0].id, projectId)
    }).immediate()
}

function addProject(internshipId, projectId) {
    const project = db.prepare("SELECT archived_at FROM project WHERE id = ?").get(projectId)
    if (!project) return { status: 404, body: { error: "Project not found." } }
    if (project.archived_at !== null) {
        return { status: 409, body: { error: "Archived projects cannot receive assignments." } }
    }

    const current = db.prepare(`
        SELECT id FROM project_assignment WHERE internship_id = ? AND project_id = ? AND ended_at IS NULL
    `).get(internshipId, projectId)
    if (current) return { status: 200, body: { message: "Intern is already assigned to this project." } }

    db.prepare("INSERT INTO project_assignment (internship_id, project_id, assigned_at) VALUES (?, ?, ?)")
        .run(internshipId, projectId, new Date().toISOString())
    return { status: 201, body: { message: "Project assignment added." } }
}

function endProject(internshipId, projectId) {
    const current = db.prepare(`
        SELECT id, project_id FROM project_assignment WHERE internship_id = ? AND ended_at IS NULL
    `).all(internshipId)
    // Older clients omit the project ID when ending their sole assignment.
    if (!projectId && current.length > 1) {
        return { status: 409, body: { error: "Choose which project assignment to end." } }
    }
    const assignment = projectId ? current.find(row => row.project_id === projectId) : current[0]
    if (!assignment) return { status: 200, body: { message: "No active assignment to end." } }

    const openTimer = db.prepare(`
        SELECT 1 FROM task_time_entry e
        JOIN task_assignment a ON a.id = e.task_assignment_id
        JOIN task t ON t.id = a.task_id
        WHERE a.internship_id = ? AND t.project_id = ? AND e.ended_at IS NULL
    `).get(internshipId, assignment.project_id)
    if (openTimer) {
        return { status: 409, body: { error: "Finish open task time sessions in this project before ending its assignment." } }
    }

    const now = new Date().toISOString()
    db.prepare("UPDATE project_assignment SET ended_at = ? WHERE id = ?").run(now, assignment.id)
    db.prepare(`
        UPDATE task_assignment SET ended_at = ?
        WHERE internship_id = ? AND ended_at IS NULL
            AND task_id IN (SELECT id FROM task WHERE project_id = ?)
    `).run(now, internshipId, assignment.project_id)
    return { status: 200, body: { message: "Project assignment ended." } }
}

internshipsRouter.get("/", requireSupervisor, (req, res) => {
    const interns = db.prepare(`
        SELECT
            u.id,
            u.first_name AS firstName,
            u.last_name AS lastName,
            u.email,
            u.is_enabled AS isEnabled,
            u.expected_weekly_hours AS expectedWeeklyHours,
            u.working_days AS workingDays,
            (SELECT ended_at FROM internship WHERE intern_id = u.id AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1) AS lastEndedAt,
            (SELECT outcome FROM internship WHERE intern_id = u.id AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1) AS lastOutcome,
            (SELECT project.name FROM project_assignment pa
                JOIN project ON project.id = pa.project_id
                JOIN internship history ON history.id = pa.internship_id
                WHERE history.intern_id = u.id AND pa.ended_at IS NOT NULL
                ORDER BY pa.ended_at DESC LIMIT 1) AS lastProjectName,
            i.id AS internshipId,
            i.started_at AS startedAt,
            (SELECT json_group_array(json_object('id', p.id, 'name', p.name) ORDER BY p.name COLLATE NOCASE, p.id)
             FROM project_assignment pa JOIN project p ON p.id = pa.project_id
             WHERE pa.internship_id = i.id AND pa.ended_at IS NULL) AS currentProjects
        FROM user_account u
        LEFT JOIN internship i ON i.intern_id = u.id AND i.ended_at IS NULL
        WHERE u.role = 'INTERN'
        ORDER BY u.first_name, u.last_name
    `).all()

    res.send({ interns: interns.map((intern) => {
        const currentProjects = JSON.parse(intern.currentProjects)
        const soleProject = currentProjects.length === 1 ? currentProjects[0] : null
        return {
            ...intern, workingDays: JSON.parse(intern.workingDays), currentProjects,
            currentProjectId: soleProject?.id ?? null,
            currentProjectName: soleProject?.name ?? null
        }
    }) })
})

internshipsRouter.post("/:internId/activate", requireSupervisor, trackDatabaseWork(async (req, res) => {
    const hasStartDate = req.body?.startDate !== undefined
    const startedAt = hasStartDate ? parseStartDate(req.body.startDate) : new Date().toISOString()

    if (!startedAt) {
        return res.status(400).send({
            error: "Please choose a valid internship start date.",
            fieldErrors: { startDate: "Start date must be a real date on or before today." }
        })
    }

    const result = db.transaction(() => {
        const intern = db.prepare(`
            SELECT id, role, email
            FROM user_account
            WHERE id = ?
        `).get(req.params.internId)

        if (!intern || intern.role !== "INTERN") {
            return {
                status: 404,
                body: { error: "Intern not found." }
            }
        }

        const activeInternship = db.prepare(`
            SELECT id
            FROM internship
            WHERE intern_id = ? AND ended_at IS NULL
        `).get(intern.id)

        if (activeInternship) {
            return {
                status: 409,
                body: { error: "Intern already has an active internship." }
            }
        }

        const previousInternship = hasStartDate ? db.prepare(`
            SELECT ended_at AS endedAt FROM internship
            WHERE intern_id = ? AND ended_at IS NOT NULL
            ORDER BY julianday(ended_at) DESC LIMIT 1
        `).get(intern.id) : null

        if (previousInternship && req.body.startDate < copenhagenDate(previousInternship.endedAt)) {
            return {
                status: 400,
                body: {
                    error: "The start date overlaps a previous internship.",
                    fieldErrors: { startDate: "Choose a start date on or after the day the previous internship ended." }
                }
            }
        }

        const effectiveStartedAt = previousInternship && Date.parse(previousInternship.endedAt) > Date.parse(startedAt)
            ? previousInternship.endedAt
            : startedAt

        db.prepare(`
            INSERT INTO internship (intern_id, started_at)
            VALUES (?, ?)
        `).run(intern.id, effectiveStartedAt)

        db.prepare(`
            UPDATE user_account
            SET is_enabled = 1
            WHERE id = ?
        `).run(intern.id)

        return {
            status: 201,
            email: intern.email,
            body: { message: "Intern activated successfully." }
        }
    }).immediate()

    // Activation is already committed. A delivery failure must never undo it.
    if (result.status === 201) {
        result.body.notification = await notifyActivation(result.email, req.socket.server)
    }
    res.status(result.status).send(result.body)
}))

function hasOpenTimeSessions(internshipId) {
    const attendance = db.prepare(`
        SELECT id
        FROM attendance_session
        WHERE internship_id = ?
          AND checked_out_at IS NULL
        LIMIT 1
    `).get(internshipId)

    const taskTime = db.prepare(`
        SELECT tte.id
        FROM task_time_entry tte
        JOIN task_assignment ta
            ON tte.task_assignment_id = ta.id
        WHERE ta.internship_id = ?
          AND tte.ended_at IS NULL
        LIMIT 1
    `).get(internshipId)

    return Boolean(attendance || taskTime)
}

internshipsRouter.post("/:internId/deactivate", requireSupervisor, (req, res) => {
    const result = db.transaction(() => {
        const internship = db.prepare(`
            SELECT i.id
            FROM internship i
            JOIN user_account u ON u.id = i.intern_id
            WHERE u.id = ?
              AND u.role = 'INTERN'
              AND i.ended_at IS NULL
        `).get(req.params.internId)

        if (!internship) {
            return {
                status: 409,
                body: { error: "No active internship found." }
            }
        }

        if (hasOpenTimeSessions(internship.id)) {
            return {
                status: 409,
                body: {
                    error: "Cannot deactivate an intern with unfinished time sessions."
                }
            }
        }

        const outcome = req.body?.outcome

        if (!["COMPLETED", "DISCONTINUED"].includes(outcome)) {
            return {
                status: 400,
                body: { error: "Choose COMPLETED or DISCONTINUED." }
            }
        }

        const endedAt = new Date().toISOString()

        db.prepare(`
            UPDATE project_assignment
            SET ended_at = ?
            WHERE internship_id = ?
              AND ended_at IS NULL
        `).run(endedAt, internship.id)

        db.prepare(`
            UPDATE task_assignment
            SET ended_at = ?
            WHERE internship_id = ?
              AND ended_at IS NULL
        `).run(endedAt, internship.id)

        db.prepare(`
            UPDATE internship
            SET ended_at = ?, outcome = ?
            WHERE id = ?
        `).run(endedAt, outcome, internship.id)

        db.prepare(`
            UPDATE user_account
            SET is_enabled = 0
            WHERE id = ?
        `).run(req.params.internId)
        revokeAccountAccess(req.params.internId)

        return {
            status: 200,
            body: { message: "Intern deactivated successfully." }
        }
    }).immediate()

    res.status(result.status).send(result.body)
})
