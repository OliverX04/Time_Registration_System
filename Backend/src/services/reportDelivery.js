import nodemailer from "nodemailer"
import db from "../database/db.js"
import { copenhagenDate, copenhagenTimestamp } from "../validation/internshipDates.js"
import { getReportSettings, previewReport } from "./attendanceReports.js"

function mailSettings() {
    const { MAIL_MODE, SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env
    if (MAIL_MODE === "mailpit") {
        return {
            mode: "mailpit",
            from: "attendance@example.test",
            options: { host: "127.0.0.1", port: 1025, ignoreTLS: true }
        }
    }
    if (MAIL_MODE !== "smtp") return { mode: "off" }

    const port = Number(process.env.SMTP_PORT || 587)
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM || !Number.isInteger(port) || port < 1 || port > 65535) {
        return { mode: "smtp" }
    }
    return {
        mode: "smtp",
        from: SMTP_FROM,
        options: {
            host: SMTP_HOST, port, secure: port === 465, requireTLS: true,
            auth: { user: SMTP_USER, pass: SMTP_PASS }
        }
    }
}

async function sendEmail(to, subject, text) {
    const { options, from } = mailSettings()
    if (!options) throw new Error("Email is not configured.")
    const transport = nodemailer.createTransport({
        ...options, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000
    })
    await transport.sendMail({
        from: { name: "Time Registration", address: from },
        to: { name: "", address: to },
        subject, text
    })
}

export function sendTestEmail(to) {
    return sendEmail(to, "Time Registration test email",
        "This is a test from the attendance reports page. No attendance records are included.")
}

export function getRecipients() {
    return db.prepare("SELECT id, email FROM user_account WHERE role = 'SUPERVISOR' AND is_enabled = 1 ORDER BY email").all()
}

export function deliveryStatus() {
    const { mode, options } = mailSettings()
    const lastRun = db.prepare(`
        SELECT report_date AS date, MAX(attempted_at) AS attemptedAt,
            SUM(status = 'sent') AS sent, SUM(status = 'failed') AS failed, SUM(status = 'pending') AS pending
        FROM report_delivery GROUP BY report_date ORDER BY report_date DESC LIMIT 1
    `).get() ?? null
    return { mode, configured: Boolean(options), lastRun }
}

export async function sendDueReports(now = new Date(), send = sendEmail) {
    if (!mailSettings().options) return
    const settings = getReportSettings()
    const date = copenhagenDate(now)
    if (!settings.enabled || now.getTime() < Date.parse(copenhagenTimestamp(date, settings.cutoff))) return

    const report = previewReport(date, settings, now)
    if (!report.missing.length) return
    const subject = `Missing check-ins on ${date}`
    const names = report.missing.map(intern => `- ${intern.firstName} ${intern.lastName}`).join("\n")
    const text = `These Interns had no check-in by ${settings.cutoff} on ${date} (Danish local time).\n\n${names}`
    const retryBefore = new Date(now.getTime() - 5 * 60_000).toISOString()

    for (const { id, email } of getRecipients()) {
        // Reserve before contacting SMTP so a restart or overlapping timer cannot resend.
        const claim = db.prepare(`
            INSERT INTO report_delivery (report_date, supervisor_id, attempted_at, status)
            VALUES (?, ?, ?, 'pending')
            ON CONFLICT(report_date, supervisor_id) DO UPDATE SET
                attempted_at = excluded.attempted_at, status = 'pending'
            WHERE status = 'failed' AND attempted_at <= ?
        `).run(date, id, now.toISOString(), retryBefore)
        if (!claim.changes) continue

        let status = "sent"
        try {
            await send(email, subject, text)
        } catch (error) {
            // A lost connection after submission may mean the server already accepted it.
            // Retry only definite failures. Leave uncertain deliveries pending for review.
            const rejected = error.responseCode >= 400 || error.command === "CONN" ||
                ["EAUTH", "EDNS", "EENVELOPE", "ECONNECTION"].includes(error.code)
            status = rejected ? "failed" : "pending"
            console.error(`Attendance report for ${date} was not confirmed (${status}).`)
        }
        db.prepare("UPDATE report_delivery SET status = ? WHERE report_date = ? AND supervisor_id = ?")
            .run(status, date, id)
    }
}
