import express from "express"
import db from "../database/db.js"
import { requireAuth } from "../security/requireAuth.js"
import { getReportSettings, previewReport, saveReportSettings } from "../services/attendanceReports.js"
import { copenhagenDate, isCalendarDate } from "../validation/internshipDates.js"

export const attendanceReportsRouter = express.Router()

attendanceReportsRouter.use(requireAuth, (req, res, next) => {
    const supervisor = db.prepare(
        "SELECT 1 FROM user_account WHERE id = ? AND role = 'SUPERVISOR' AND is_enabled = 1"
    ).get(req.user.id)
    if (!supervisor) return res.status(403).send({ error: "Supervisor access required." })
    res.set("Cache-Control", "no-store")
    next()
})

function reportPage(req, res) {
    const recipients = db.prepare(
        "SELECT email FROM user_account WHERE role = 'SUPERVISOR' AND is_enabled = 1 ORDER BY email"
    ).all().map(row => row.email)
    res.send({ settings: getReportSettings(), recipients, today: copenhagenDate(new Date()) })
}

attendanceReportsRouter.get("/", reportPage)

attendanceReportsRouter.put("/", (req, res) => {
    const error = saveReportSettings(req.user.id, req.body)
    if (error) return res.status(400).send({ error })
    reportPage(req, res)
})

attendanceReportsRouter.get("/preview", (req, res) => {
    if (!isCalendarDate(req.query.date)) return res.status(400).send({ error: "Choose a valid report date." })
    res.send(previewReport(req.query.date))
})
