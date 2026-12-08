import express from "express"
import db from "../database/db.js"
import { createManualBackup, deleteBackup, getBackupSchedule, InvalidDatabaseFile, listBackups, loadDatabaseFile, restoreBackup, setBackupSchedule } from "../database/backups.js"
import { hasPendingDatabaseWork } from "../database/pendingWork.js"
import { requireAuth } from "../security/requireAuth.js"
import { isSendingBackup, saveWeeklyBackupEmail, weeklyBackupEmailPage } from "../services/weeklyBackupEmail.js"

export const databaseBackupsRouter = express.Router()
const busy = { error: "An account request or email is still in progress. Try again in a moment." }

function requireSupervisor(req, res, next) {
    const supervisor = db.prepare(
        "SELECT 1 FROM user_account WHERE id = ? AND role = 'SUPERVISOR' AND is_enabled = 1"
    ).get(req.user.id)
    if (!supervisor) {
        return res.status(403).send({ error: "Supervisor access required." })
    }
    res.set("Cache-Control", "no-store")
    next()
}

databaseBackupsRouter.use(requireAuth, requireSupervisor)

databaseBackupsRouter.get("/", (req, res) => {
    res.send({ backups: listBackups(), schedule: getBackupSchedule(), weeklyEmail: weeklyBackupEmailPage() })
})

databaseBackupsRouter.put("/weekly-email", (req, res) => {
    if (isSendingBackup()) return res.status(409).send(busy)
    const error = saveWeeklyBackupEmail(req.body)
    if (error) return res.status(400).send({ error })
    res.send({ weeklyEmail: weeklyBackupEmailPage() })
})

databaseBackupsRouter.post("/", (req, res) => {
    res.status(201).send({ backup: createManualBackup() })
})

databaseBackupsRouter.put("/schedule", (req, res) => {
    const schedule = setBackupSchedule(req.body)
    if (!schedule) {
        return res.status(400).send({ error: "Choose a valid backup frequency, time and day." })
    }
    res.send({ schedule })
})

databaseBackupsRouter.delete("/:id", (req, res) => {
    if (isSendingBackup(req.params.id)) return res.status(409).send(busy)
    if (!deleteBackup(req.params.id)) {
        return res.status(404).send({ error: "Backup not found." })
    }
    res.send({ message: "Backup deleted." })
})

databaseBackupsRouter.post("/restore", (req, res) => {
    if (hasPendingDatabaseWork()) {
        return res.status(409).send(busy)
    }
    try {
        if (!restoreBackup(req.body?.id)) {
            return res.status(404).send({ error: "Backup not found." })
        }
        res.send({ message: "Database restored. Sign in again." })
    } catch (error) {
        console.error("Database restore failed:", error)
        res.status(500).send({ error: "Unable to restore the selected backup." })
    }
})

const databaseUpload = express.raw({ type: "application/octet-stream", limit: "32mb", inflate: false })

// Recheck authorization after reading the file in case another restore completed during upload.
databaseBackupsRouter.post("/load", databaseUpload, requireAuth, requireSupervisor, (req, res) => {
    if (hasPendingDatabaseWork()) {
        return res.status(409).send(busy)
    }
    try {
        loadDatabaseFile(req.body)
        res.send({ message: "Database loaded. Sign in again." })
    } catch (error) {
        if (error instanceof InvalidDatabaseFile) {
            return res.status(400).send({ error: error.message })
        }
        if (error.code === "SQLITE_NOTADB" || error.code?.startsWith("SQLITE_CORRUPT")) {
            return res.status(400).send({ error: "The database file is damaged." })
        }
        console.error("Database upload failed:", error)
        res.status(500).send({ error: "Unable to load the database file." })
    }
})
