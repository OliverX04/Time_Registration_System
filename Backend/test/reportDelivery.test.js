import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { copenhagenDate } from "../src/validation/internshipDates.js"

test("scheduled reports are private and retries do not repeat accepted or uncertain deliveries", async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "report-delivery-"))
    process.env.DATABASE_PATH = path.join(dir, "test.sqlite")
    process.env.MAIL_MODE = "mailpit"
    const db = await import("../src/database/db.js")
    const { createManualBackup, restoreBackup } = await import("../src/database/backups.js")
    const { saveReportSettings } = await import("../src/services/attendanceReports.js")
    const { sendDueReports, deliveryStatus } = await import("../src/services/reportDelivery.js")
    t.after(() => {
        db.default.close()
        fs.rmSync(dir, { recursive: true, force: true })
    })
    db.default.exec(`
        INSERT INTO user_account (id, first_name, last_name, email, password_hash, role, is_enabled) VALUES
            ('a', 'A', 'One', 'a@example.com', '-', 'SUPERVISOR', 1),
            ('b', 'B', 'Two', 'b@example.com', '-', 'SUPERVISOR', 1),
            ('c', 'C', 'Three', 'c@example.com', '-', 'SUPERVISOR', 1),
            ('d', 'D', 'Four', 'd@example.com', '-', 'SUPERVISOR', 0),
            ('mia', 'Mia', 'Jensen', 'mia@example.com', '-', 'INTERN', 1);
    `)

    const messages = []
    async function send(to, subject, text) {
        messages.push({ to, subject, text })
        if (to === "b@example.com" && messages.filter(message => message.to === to).length === 1) {
            throw Object.assign(new Error(), { responseCode: 451 })
        }
        if (to === "c@example.com") throw new Error("Connection lost after submission")
    }
    const settings = { enabled: true, cutoff: "09:00", weekdays: [1, 2, 3, 4, 5], skips: [] }
    const cutoff = new Date("2026-06-08T07:00:00Z")
    saveReportSettings("a", settings)
    await sendDueReports(cutoff, send) // Nobody missing.
    db.default.exec("INSERT INTO internship (intern_id, started_at) VALUES ('mia', '2026-06-01T00:00:00Z')")
    await sendDueReports(new Date(cutoff.getTime() - 1), send)
    saveReportSettings("a", { ...settings, enabled: false })
    await sendDueReports(cutoff, send)
    saveReportSettings("a", { ...settings, skips: [{ from: "2026-06-08", to: "2026-06-08" }] })
    await sendDueReports(cutoff, send)
    assert.equal(messages.length, 0)

    saveReportSettings("a", settings)
    await Promise.all([sendDueReports(cutoff, send), sendDueReports(cutoff, send)])
    assert.deepEqual(messages.map(m => m.to).sort(), ["a@example.com", "b@example.com", "c@example.com"])
    assert.match(messages[0].text, /Mia Jensen/)
    assert.equal(deliveryStatus().lastRun.failed, 1)
    await sendDueReports(new Date("2026-06-08T07:04:59Z"), send)
    assert.equal(messages.length, 3)
    await sendDueReports(new Date("2026-06-08T07:05:00Z"), send)
    assert.equal(messages.length, 4)
    assert.equal(messages[3].to, "b@example.com")
    assert.equal(deliveryStatus().lastRun.sent, 2)
    assert.equal(deliveryStatus().lastRun.pending, 1)

    const snapshot = createManualBackup()
    const today = copenhagenDate(new Date())
    db.default.prepare("INSERT OR REPLACE INTO report_delivery VALUES (?, 'a', ?, 'sent')").run(today, new Date().toISOString())
    restoreBackup(snapshot.id)
    assert.equal(db.default.prepare(
        "SELECT status FROM report_delivery WHERE report_date = ? AND supervisor_id = 'a'"
    ).get(today).status, "sent")
})
