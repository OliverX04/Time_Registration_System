import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { databasePath } from "../src/database/db.js"
import { getBackupSchedule } from "../src/database/backups.js"
import { getReportSettings } from "../src/services/attendanceReports.js"
import { mailSettings } from "../src/services/mailTransport.js"
import { server } from "../src/index.js"
import { getNetworkLinks } from "../src/services/networkLinks.js"

server.on("error", error => {
    console.error(error.code === "EADDRINUSE"
        ? "This port is already in use. Close the other server or change PORT in Backend/.env."
        : error.message)
    process.exitCode = 1
})

server.once("listening", async () => {
    const { address, port } = server.address()
    const local = ["0.0.0.0", "::"].includes(address) ? "127.0.0.1" : address
    const url = `http://${local.includes(":") ? "[" + local + "]" : local}:${port}/login`
    console.log("\nTime Registration -", new Date().toLocaleString("en-GB"))
    console.log("Node.js:", process.version)
    console.log("Database:", databasePath)
    const log = resolve("../setup.log")
    if (existsSync(log)) console.log("Last installation log:", log)
    const mail = mailSettings()
    const modes = { off: "Off", mailpit: "Mailpit (local testing)", smtp: mail.options ? "SMTP configured" : "SMTP settings incomplete" }
    console.log("Email:", modes[mail.mode])
    try {
        const report = getReportSettings()
        console.log("Attendance reports:", report.enabled ? `${report.cutoff} Danish time on selected days` : "Off")
        if (report.enabled && !mail.options) console.warn("Reports cannot be sent until email is configured.")
    } catch {
        console.warn("Could not read the attendance report schedule.")
    }
    try {
        const backup = getBackupSchedule()
        const day = backup.frequency === "weekly" ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][backup.weekday] : "Daily"
        console.log("Backup schedule:", day, "at", backup.time, "Danish time")
    } catch {
        console.warn("Could not read the backup schedule.")
    }
    console.log("\nOpen on this PC:", url)
    console.log("Keep this window open. Press Ctrl+C to stop the application.")
    spawn("explorer.exe", [url], { stdio: "ignore" })
        .on("error", () => console.log("Open the address above in your browser."))

    if (address.startsWith("127.") || address === "::1") {
        if (process.env.APP_BASE_URL) {
            console.log("Account emails use APP_BASE_URL. Check that recipients can open that address.")
        } else {
            console.log("Only this PC can open the app, including invitation and password reset links.")
            console.log("To share, stop the server and run Configure network.cmd.")
        }
        return
    }
    try {
        const links = await getNetworkLinks(address, port)
        if (links.length) {
            console.log("Copy the link for your network from Supervisor Home:")
            for (const link of links) console.log(`  ${link.name}: ${link.url}`)
            return
        }
    } catch {
        // The application remains usable if Windows cannot list network addresses.
    }
    console.log("No local network link found. Check your connection and reopen Supervisor Home.")
})
