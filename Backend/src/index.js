import { app } from "./app.js"
import { ensureScheduledBackup } from "./database/backups.js"
import { sendDueReports } from "./services/reportDelivery.js"
import { sendDueBackupEmail } from "./services/weeklyBackupEmail.js"

const port = Number(process.env.PORT || 3100)
const host = process.env.HOST || "0.0.0.0"

export const server = app.listen(port, host, () => {
    console.log(`Server running on http://localhost:${port}`)
    checkBackupSchedule()
    setInterval(checkBackupSchedule, 60_000).unref()
    checkReports()
    setInterval(checkReports, 30_000).unref()
})

function checkReports() {
    sendDueReports().catch(() => console.error("Could not check the attendance report schedule."))
}

function checkBackupSchedule() {
    try {
        ensureScheduledBackup()
    } catch (error) {
        console.error("Scheduled database backup failed:", error)
    }
    sendDueBackupEmail().catch(() => console.error("Could not check the weekly backup email schedule."))
}
