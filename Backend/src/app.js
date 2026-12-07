import express from "express"
import cors from "cors"
import { existsSync } from "node:fs"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { signupRouter } from "./routes/signup.js"
import { loginRouter } from "./routes/login.js"
import { accountRouter } from "./routes/account.js"
import { projectsRouter } from "./routes/projects.js"
import { attendanceRouter } from "./routes/attendance.js"
import { attendanceReportsRouter } from "./routes/attendanceReports.js"
import { internshipsRouter } from "./routes/internships.js"
import { taskTimeRouter } from "./routes/taskTime.js"
import { statisticsRouter } from "./routes/statistics.js"
import { supervisorsRouter } from "./routes/supervisors.js"
import { databaseBackupsRouter } from "./routes/databaseBackups.js"

export const app = express()

app.use(cors({ exposedHeaders: "Authorization" }))
app.use(express.json())

app.use("/signup", signupRouter)
app.use("/login", loginRouter)
app.use("/account", accountRouter)
app.use("/projects", projectsRouter)
app.use("/attendance", attendanceRouter)
app.use("/attendance-reports", attendanceReportsRouter)
app.use("/internships", internshipsRouter)
app.use("/task-time", taskTimeRouter)
app.use("/statistics", statisticsRouter)
app.use("/supervisors", supervisorsRouter)
app.use("/database-backups", databaseBackupsRouter)

const webIndex = fileURLToPath(new URL("../../Frontend/dist/index.html", import.meta.url))

if (existsSync(webIndex)) {
    app.use(express.static(dirname(webIndex), { index: false }))
    const pages = ["/", "/login", "/register", "/accept-invitation", "/change-password", "/forgot-password", "/reset-password", "/intern-dashboard{/*page}", "/supervisor-dashboard{/*page}"]
    app.get(pages, (req, res, next) => {
        if (!req.accepts("html")) return next()
        res.sendFile(webIndex)
    })
}

app.use((req, res) => res.status(404).json({ error: "Not found." }))

app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
        return res.status(400).send({
            error: "Request body must be valid JSON.",
            fieldErrors: { body: "Check the JSON request body." }
        })
    }

    if (err.type === "entity.too.large") {
        return res.status(413).send({ error: "Request body is too large." })
    }

    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500
    res.status(status).send({ error: status < 500 ? "Invalid request." : "An unexpected server error occurred." })
})
