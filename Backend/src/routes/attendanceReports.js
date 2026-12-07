import express from "express"
import db from "../database/db.js"
import { requireAuth } from "../security/requireAuth.js"
import { getReportSettings, previewReport, saveReportSettings } from "../services/attendanceReports.js"
import { copenhagenDate, isCalendarDate } from "../validation/internshipDates.js"
import { deliveryStatus, getRecipients, sendTestEmail } from "../services/reportDelivery.js"

export const attendanceReportsRouter = express.Router()

attendanceReportsRouter.use(requireAuth, (req, res, next) => {
    const supervisor = db.prepare(
        "SELECT email FROM user_account WHERE id = ? AND role = 'SUPERVISOR' AND is_enabled = 1"
    ).get(req.user.id)
    if (!supervisor) return res.status(403).send({ error: "Supervisor access required." })
    req.supervisorEmail = supervisor.email
    res.set("Cache-Control", "no-store")
    next()
})

function reportPage(req, res) {
    const recipients = getRecipients().map(row => row.email)
    res.send({
        settings: getReportSettings(),
        recipients,
        testRecipient: req.supervisorEmail,
        today: copenhagenDate(new Date()),
        delivery: deliveryStatus()
    })
}

attendanceReportsRouter.get("/", reportPage)

attendanceReportsRouter.post("/test", async (req, res) => {
    const { configured, mode } = deliveryStatus()
    if (!configured) return res.status(503).send({ error: "Check the mail settings on the server." })
    try {
        await sendTestEmail(req.supervisorEmail)
        res.send({ message: mode === "mailpit"
            ? "Mailpit captured the test email. Open the local Mailpit inbox on the server PC."
            : "The mail server accepted the test email. Check your inbox and spam folder to confirm delivery."
        })
    } catch {
        res.status(502).send({ error: mode === "mailpit"
            ? "Could not send the test email. Check that Mailpit is running."
            : "Could not send the test email. Check the server connection and SMTP settings." })
    }
})

attendanceReportsRouter.put("/", (req, res) => {
    const error = saveReportSettings(req.user.id, req.body)
    if (error) return res.status(400).send({ error })
    reportPage(req, res)
})

attendanceReportsRouter.get("/preview", (req, res) => {
    if (!isCalendarDate(req.query.date)) return res.status(400).send({ error: "Choose a valid report date." })
    res.send(previewReport(req.query.date))
})
