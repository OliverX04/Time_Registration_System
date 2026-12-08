import Database from "better-sqlite3"
import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import db, { databasePath, openDatabase, replaceDatabase } from "./db.js"
import { defaultSchedule, latestScheduledSlot, publicSchedule, validateSchedule } from "./backupSchedule.js"
import { copenhagenDate } from "../validation/internshipDates.js"

const directory = `${databasePath}.backups`
const scheduledName = /^(?:daily|weekly)-\d{4}-\d{2}-\d{2}(?:T\d{2}_\d{2})?\.sqlite$/
const snapshotName = /^(?:before-restore|manual)-\d{4}-\d{2}-\d{2}T\d{2}_\d{2}_\d{2}\.\d{3}Z-[a-f0-9-]{36}\.sqlite$/

function hasEnabledSupervisor(connection) {
    return Boolean(connection.prepare(
        "SELECT 1 FROM user_account WHERE role = 'SUPERVISOR' AND is_enabled = 1 LIMIT 1"
    ).get())
}

function describeBackup(filename, stats) {
    return {
        id: filename,
        type: filename.startsWith("before-restore-") ? "before-restore" : filename.split("-")[0],
        createdAt: stats.mtime.toISOString()
    }
}

function reserveDirectory(parent) {
    return fs.mkdtempSync(path.join(parent, ".time-registration-"))
}

export function readBackupMetadata(filename) {
    const file = path.join(directory, filename)
    if (!fs.existsSync(file)) return undefined
    return JSON.parse(fs.readFileSync(file, "utf8"))
}

function readSchedule() {
    const settings = readBackupMetadata("schedule.json")
    if (settings === undefined) return defaultSchedule
    const schedule = validateSchedule(settings)
    if (!schedule || !Number.isFinite(Date.parse(settings.updatedAt))) {
        throw new Error("Invalid backup schedule on disk.")
    }
    return { ...schedule, updatedAt: settings.updatedAt }
}

export function getBackupSchedule() {
    return publicSchedule(readSchedule())
}

export function setBackupSchedule(value) {
    const schedule = validateSchedule(value)
    if (!schedule) return null
    const current = readSchedule()
    if (current.frequency === schedule.frequency && current.time === schedule.time && current.weekday === schedule.weekday) {
        return publicSchedule(current)
    }

    writeBackupMetadata("schedule.json", { ...schedule, updatedAt: new Date().toISOString() })
    return publicSchedule(schedule)
}

export function writeBackupMetadata(filename, settings) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
    const scratch = reserveDirectory(directory)
    try {
        const candidate = path.join(scratch, filename)
        fs.writeFileSync(candidate, JSON.stringify(settings), { flag: "wx", mode: 0o600 })
        fs.renameSync(candidate, path.join(directory, filename))
    } finally {
        fs.rmSync(scratch, { recursive: true, force: true })
    }
}

function saveSnapshot(filename) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
    const scratch = reserveDirectory(directory)
    try {
        const candidate = path.join(scratch, "snapshot.sqlite")
        db.prepare("VACUUM INTO ?").run(candidate)
        fs.renameSync(candidate, path.join(directory, filename))
    } finally {
        fs.rmSync(scratch, { recursive: true, force: true })
    }
}

export function ensureScheduledBackup() {
    const schedule = readSchedule()
    const slot = latestScheduledSlot(schedule, new Date())
    if (schedule.updatedAt && slot <= latestScheduledSlot(schedule, new Date(schedule.updatedAt))) return
    scheduledSnapshot(schedule.frequency, slot)
}

export function scheduledSnapshot(frequency, slot) {
    const filename = `${frequency}-${slot}.sqlite`
    const target = path.join(directory, filename)
    if (fs.existsSync(`${target}.deleted`)) return null
    if (fs.existsSync(target)) return target
    if (!hasEnabledSupervisor(db)) return null
    saveSnapshot(filename)
    return target
}

export function createManualBackup() {
    const timestamp = new Date().toISOString().replaceAll(":", "_")
    const filename = `manual-${timestamp}-${randomUUID()}.sqlite`
    saveSnapshot(filename)
    return describeBackup(filename, fs.statSync(path.join(directory, filename)))
}

export function listBackups() {
    if (!fs.existsSync(directory)) return []
    return fs.readdirSync(directory, { withFileTypes: true })
        .filter(entry => entry.isFile() && (scheduledName.test(entry.name) || snapshotName.test(entry.name)))
        .map(entry => describeBackup(entry.name, fs.statSync(path.join(directory, entry.name))))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

function findBackupFile(id) {
    if (typeof id !== "string" || (!scheduledName.test(id) && !snapshotName.test(id))) return null
    const source = path.join(directory, id)
    return fs.lstatSync(source, { throwIfNoEntry: false })?.isFile() ? source : null
}

export function deleteBackup(id) {
    const source = findBackupFile(id)
    if (!source) return false
    if (scheduledName.test(id)) {
        // Keep the completed slot recorded so the scheduler does not recreate it.
        fs.writeFileSync(`${source}.deleted`, "", { flag: "a", mode: 0o600 })
    }
    fs.unlinkSync(source)
    return true
}

export function restoreBackup(id) {
    const source = findBackupFile(id)
    if (!source) return false
    restoreDatabaseFile(source)
    return true
}

export class InvalidDatabaseFile extends Error {}

export function loadDatabaseFile(contents) {
    if (!Buffer.isBuffer(contents) || contents.length < 100 ||
        contents.toString("ascii", 0, 16) !== "SQLite format 3\0") {
        throw new InvalidDatabaseFile("Choose a valid SQLite database file.")
    }
    if (contents[18] !== 1 || contents[19] !== 1) {
        throw new InvalidDatabaseFile("Choose a standalone SQLite backup made with Back up now.")
    }

    const scratch = reserveDirectory(path.dirname(databasePath))
    try {
        const source = path.join(scratch, "upload.sqlite")
        fs.writeFileSync(source, contents, { flag: "wx", mode: 0o600 })
        restoreDatabaseFile(source, true)
    } finally {
        fs.rmSync(scratch, { recursive: true, force: true })
    }
}

function readSchema(connection) {
    return connection.prepare(`
        SELECT type, name, tbl_name, replace(sql, char(13), '') AS sql FROM sqlite_schema ORDER BY type, name
    `).all()
}

function validateUploadedDatabase(backup) {
    const expected = openDatabase(":memory:")
    try {
        const uploaded = readSchema(backup)
        const schema = JSON.stringify(uploaded)
        // Opening an older copy creates these additive tables. If present, their schema must match.
        const missing = ["account_security", "attendance_rejection"].filter(
            table => !uploaded.some(row => row.tbl_name === table)
        )
        function matches(connection) {
            const rows = readSchema(connection)
            return schema === JSON.stringify(rows.filter(row => !missing.includes(row.tbl_name)))
        }
        if (!matches(expected) && !matches(db)) {
            throw new InvalidDatabaseFile("Choose a backup compatible with this version of Time Registration System.")
        }
        if (!hasEnabledSupervisor(backup)) {
            throw new InvalidDatabaseFile("The database file must contain an enabled Supervisor account.")
        }
    } finally {
        expected.close()
    }
}

function restoreDatabaseFile(source, uploaded = false) {
    const scratch = reserveDirectory(path.dirname(databasePath))
    try {
        const candidate = path.join(scratch, "restore.sqlite")
        const backup = new Database(source, { readonly: true, fileMustExist: true })
        try {
            if (uploaded) validateUploadedDatabase(backup)
            backup.prepare("VACUUM INTO ?").run(candidate)
        } finally {
            backup.close()
        }

        const restored = openDatabase(candidate)
        try {
            const integrity = restored.pragma("integrity_check", { simple: true })
            const violations = restored.pragma("foreign_key_check")
            if (integrity !== "ok" || violations.length || !hasEnabledSupervisor(restored)) {
                throw new InvalidDatabaseFile("The database file failed validation.")
            }
            restored.prepare("INSERT OR REPLACE INTO session_revision (singleton, value) VALUES (1, ?)").run(randomUUID())
            restored.prepare("DELETE FROM supervisor_invitation WHERE used_at IS NULL").run()
            restored.prepare("DELETE FROM account_security").run()
            // Restoring an earlier snapshot cannot undo mail already submitted today.
            const today = copenhagenDate(new Date())
            for (const row of db.prepare("SELECT * FROM report_delivery WHERE report_date = ?").all(today)) {
                restored.prepare(`
                    INSERT OR REPLACE INTO report_delivery (report_date, supervisor_id, attempted_at, status)
                    VALUES (@report_date, @supervisor_id, @attempted_at, @status)
                `).run(row)
            }
        } finally {
            restored.close()
        }

        const timestamp = new Date().toISOString().replaceAll(":", "_")
        const previous = `before-restore-${timestamp}-${randomUUID()}.sqlite`
        saveSnapshot(previous)
        replaceDatabase(candidate, path.join(directory, previous))
    } finally {
        fs.rmSync(scratch, { recursive: true, force: true })
    }
}
