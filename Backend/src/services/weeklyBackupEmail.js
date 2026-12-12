import path from "node:path"
import { latestScheduledSlot, publicSchedule, validateSchedule } from "../database/backupSchedule.js"
import { readBackupMetadata, scheduledSnapshot, writeBackupMetadata } from "../database/backups.js"
import { trackDatabaseWork } from "../database/pendingWork.js"
import { sendEmail, validRecipient } from "./emailService.js"
import { deliveryDefinitelyFailed, mailSettings } from "./mailTransport.js"
import { getRecipients } from "./reportDelivery.js"

const defaultSchedule = { frequency: "weekly", time: "15:00", weekday: 5 }
const settingsFile = "weekly-email.json"
const deliveryFile = "weekly-email-delivery.json"
const retryInterval = 60 * 60_000
let activeFilename = null

export function isSendingBackup(filename = activeFilename) {
    return activeFilename !== null && activeFilename === filename
}

function readSettings() {
    const saved = readBackupMetadata(settingsFile)
    if (!saved) return { enabled: false, supervisors: [], extraEmail: "", schedule: defaultSchedule }
    const schedule = saved.schedule === undefined ? defaultSchedule : validateSchedule(saved.schedule)
    if (!schedule) throw new Error("Invalid backup email schedule on disk.")
    return { ...saved, schedule }
}

function selectedSupervisors(settings, available) {
    // A changed address or a different account in a restored database needs a fresh selection.
    return available.filter(({ id, email }) =>
        settings.supervisors.some(saved => saved.id === id && saved.email === email))
}

export function weeklyBackupEmailPage() {
    const settings = readSettings()
    const supervisors = getRecipients()
    const { options, mode } = mailSettings()
    const run = readBackupMetadata(deliveryFile) ?? null
    return {
        settings: {
            enabled: settings.enabled, extraEmail: settings.extraEmail,
            supervisorIds: selectedSupervisors(settings, supervisors).map(row => row.id),
            schedule: publicSchedule(settings.schedule)
        },
        supervisors, configured: Boolean(options), mode,
        lastRun: run && {
            date: run.slot.slice(0, 10),
            sent: run.attempts.filter(row => row.status === "sent").length,
            failed: run.attempts.filter(row => row.status === "failed").length,
            pending: run.attempts.filter(row => row.status === "pending").length
        }
    }
}

export function saveWeeklyBackupEmail(value, now = new Date()) {
    if (typeof value?.enabled !== "boolean" || !Array.isArray(value.supervisorIds) ||
        typeof value.extraEmail !== "string") return "Choose valid backup email settings."
    const extraEmail = value.extraEmail.trim().toLowerCase()
    if (extraEmail && !validRecipient(extraEmail)) return "Enter one valid additional email address."
    const supervisors = getRecipients().filter(row => value.supervisorIds.includes(row.id))
    if (supervisors.length !== new Set(value.supervisorIds).size || supervisors.some(row => !validRecipient(row.email))) {
        return "Choose active Supervisors with valid email addresses."
    }
    if (value.enabled && !supervisors.length && !extraEmail) return "Choose at least one backup recipient."

    const previous = readSettings()
    const schedule = value.schedule === undefined ? previous.schedule : validateSchedule(value.schedule)
    if (!schedule) return "Choose a valid backup email frequency, time and day."
    if (previous.enabled !== value.enabled || previous.extraEmail !== extraEmail ||
        JSON.stringify(previous.supervisors) !== JSON.stringify(supervisors) ||
        JSON.stringify(previous.schedule) !== JSON.stringify(schedule)) {
        writeBackupMetadata(settingsFile, {
            enabled: value.enabled, supervisors, extraEmail, schedule, afterSlot: latestScheduledSlot(schedule, now)
        })
    }
}

export const sendDueBackupEmail = trackDatabaseWork(async (now = new Date(), send = sendEmail) => {
    if (activeFilename || !mailSettings().options) return
    const settings = readSettings()
    const slot = latestScheduledSlot(settings.schedule, now)
    if (!settings.enabled || slot <= settings.afterSlot) return

    const saved = readBackupMetadata(deliveryFile)
    if (saved && saved.slot > slot) return
    const run = saved?.slot === slot ? saved : { slot, attempts: [] }
    const recipients = selectedSupervisors(settings, getRecipients()).map(row => row.email.toLowerCase())
    if (settings.extraEmail) recipients.push(settings.extraEmail)
    const due = [...new Set(recipients)].filter(email => {
        const attempt = run.attempts.find(row => row.email === email)
        return !attempt || (attempt.status === "failed" && now.getTime() - Date.parse(attempt.at) >= retryInterval)
    })
    if (!due.length) return
    const file = scheduledSnapshot(settings.schedule.frequency, slot)
    if (!file) return

    activeFilename = path.basename(file)
    try {
        for (const email of due) {
            if (email !== settings.extraEmail && !selectedSupervisors(settings, getRecipients())
                .some(row => row.email.toLowerCase() === email)) continue
            const attempt = { email, status: "pending", at: now.toISOString() }
            run.attempts = run.attempts.filter(row => row.email !== email)
            run.attempts.push(attempt)
            // Record the claim outside the live database before submitting to SMTP.
            writeBackupMetadata(deliveryFile, run)
            try {
                await send(email, `Time Registration backup for ${slot.slice(0, 10)}`,
                    "The attached SQLite file contains the full database. To restore it, open Database backups and choose Load database.",
                    [{ filename: activeFilename, path: file, contentType: "application/vnd.sqlite3" }])
                attempt.status = "sent"
            } catch (error) {
                attempt.status = deliveryDefinitelyFailed(error) ? "failed" : "pending"
                console.error(`Backup email for ${slot.slice(0, 10)} was not confirmed (${attempt.status}).`)
            }
            writeBackupMetadata(deliveryFile, run)
        }
    } finally {
        activeFilename = null
    }
})
