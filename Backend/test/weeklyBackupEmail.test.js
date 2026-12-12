import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import nodemailer from "nodemailer"

test("weekly SQLite attachments go privately to the selected addresses and can be restored", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "weekly-backup-email-"))
    process.env.DATABASE_PATH = path.join(directory, "test.sqlite")
    process.env.JWT_SECRET = "weekly-backup-email-test"
    process.env.MAIL_MODE = "mailpit"
    const database = await import("../src/database/db.js")
    const { writeBackupMetadata } = await import("../src/database/backups.js")
    const { app } = await import("../src/app.js")
    const { createToken } = await import("../src/security/jwt.js")
    const { sendDueBackupEmail, weeklyBackupEmailPage } = await import("../src/services/weeklyBackupEmail.js")
    const server = app.listen(0, "127.0.0.1")
    t.after(async () => {
        await new Promise(resolve => server.close(resolve))
        database.default.close()
        fs.rmSync(directory, { recursive: true, force: true })
    })
    await new Promise(resolve => server.once("listening", resolve))
    const url = `http://127.0.0.1:${server.address().port}/database-backups`
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-26T14:00:00Z") })
    database.default.pragma("journal_mode = WAL")
    const insert = database.default.prepare(`
        INSERT INTO user_account (id, first_name, last_name, email, password_hash, role)
        VALUES (?, 'Backup', 'Fixture', ?, 'fixture-hash', ?)
    `)
    for (const id of ["a", "b", "c", "d", "intern"]) {
        insert.run(id, id + "@example.test", id === "intern" ? "INTERN" : "SUPERVISOR")
    }
    const token = id => createToken({ id, email: id + "@example.test", role: id === "intern" ? "INTERN" : "SUPERVISOR" })
    const save = (id, settings) => fetch(url + "/weekly-email", {
        method: "PUT", headers: { Authorization: "Bearer " + token(id), "Content-Type": "application/json" },
        body: JSON.stringify(settings)
    })
    const settings = { enabled: true, supervisorIds: ["a", "b", "c"], extraEmail: "Archive@example.test" }
    writeBackupMetadata("weekly-email.json", { enabled: false, supervisors: [], extraEmail: "" })
    assert.equal(weeklyBackupEmailPage().settings.enabled, false)
    assert.deepEqual(weeklyBackupEmailPage().settings.schedule, {
        frequency: "weekly", time: "15:00", weekday: 5, timeZone: "Europe/Copenhagen"
    })
    assert.equal((await save("intern", settings)).status, 403)
    assert.equal((await save("a", { ...settings, supervisorIds: ["intern"] })).status, 400)
    assert.equal((await save("a", { ...settings, extraEmail: "a@example.test,b@example.test" })).status, 400)
    assert.equal((await save("a", { ...settings, supervisorIds: [], extraEmail: "" })).status, 400)
    assert.equal((await save("a", settings)).status, 200)
    database.default.prepare("UPDATE user_account SET is_enabled = 0 WHERE id = 'c'").run()

    // Generate the same MIME bytes as SMTP, while keeping all messages inside the test.
    const transport = nodemailer.createTransport({ streamTransport: true, buffer: true })
    const messages = []
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(mail) { messages.push(await transport.sendMail(mail)) }
    }))
    const due = new Date("2026-03-27T14:00:00Z")
    await sendDueBackupEmail(new Date(due.getTime() - 1))
    process.env.MAIL_MODE = "off"
    await sendDueBackupEmail(due)
    assert.equal(messages.length, 0)
    process.env.MAIL_MODE = "mailpit"
    const delivery = sendDueBackupEmail(due)
    await Promise.all([delivery, sendDueBackupEmail(due)])
    await sendDueBackupEmail(due)
    assert.deepEqual(messages.map(m => m.envelope.to), [["a@example.test"], ["b@example.test"], ["archive@example.test"]])
    const mime = messages[0].message.toString("ascii")
    assert.match(mime, /filename=weekly-2026-03-27T15_00\.sqlite/)
    const base64 = mime.split(/Content-Disposition: attachment[^\r\n]*\r\n\r\n/i)[1].split("\r\n--")[0]
    const attachment = Buffer.from(base64, "base64")
    assert.equal(attachment.toString("ascii", 0, 16), "SQLite format 3\0")
    database.default.prepare("UPDATE user_account SET first_name = 'Later' WHERE id = 'a'").run()
    const response = await fetch(url + "/load", {
        method: "POST", headers: { Authorization: "Bearer " + token("a"), "Content-Type": "application/octet-stream" },
        body: attachment
    })
    assert.equal(response.status, 200)
    assert.equal(database.default.prepare("SELECT first_name FROM user_account WHERE id = 'a'").pluck().get(), "Backup")
    await sendDueBackupEmail(due)
    assert.equal(messages.length, 3)

    // The following Friday falls after the Danish daylight-saving transition.
    const summerSlot = new Date("2026-04-03T13:00:00Z")
    await sendDueBackupEmail(new Date(summerSlot.getTime() - 1))
    assert.equal(messages.length, 3)
    const attempted = []
    const hold = Promise.withResolvers()
    async function failTwo(to) {
        attempted.push(to)
        if (to === "a@example.test") {
            await hold.promise
            throw Object.assign(new Error(), { responseCode: 451 })
        }
        if (to === "b@example.test") throw new Error("Lost connection after submission")
    }
    const inFlight = sendDueBackupEmail(summerSlot, failTwo)
    try {
        assert.equal((await save("a", settings)).status, 409)
        const deletion = await fetch(url + "/weekly-2026-04-03T15_00.sqlite", {
            method: "DELETE", headers: { Authorization: "Bearer " + token("a") }
        })
        assert.equal(deletion.status, 409)
    } finally {
        hold.resolve()
        await inFlight
    }
    assert.deepEqual(weeklyBackupEmailPage().lastRun, { date: "2026-04-03", sent: 1, failed: 1, pending: 1 })
    await sendDueBackupEmail(new Date(summerSlot.getTime() + 59 * 60_000), failTwo)
    await sendDueBackupEmail(new Date(summerSlot.getTime() + 60 * 60_000), to => attempted.push(to))
    assert.deepEqual(attempted, ["a@example.test", "b@example.test", "archive@example.test", "a@example.test"])

    t.mock.timers.setTime(summerSlot.getTime())
    assert.equal((await save("a", { ...settings, supervisorIds: ["a", "b"], extraEmail: "A@example.test" })).status, 200)
    database.default.prepare("UPDATE user_account SET email = 'new@example.test' WHERE id = 'b'").run()
    // Catch up only the most recent missed week. The extra mailbox duplicates a selected address.
    await sendDueBackupEmail(new Date("2026-04-20T08:00:00Z"))
    assert.equal(messages.length, 4)
    assert.deepEqual(messages.at(-1).envelope.to, ["a@example.test"])
    assert.match(messages.at(-1).message.toString("ascii"), /filename=weekly-2026-04-17T15_00\.sqlite/)
    assert.equal((await save("a", { enabled: false, supervisorIds: [], extraEmail: "" })).status, 200)
    await sendDueBackupEmail(new Date("2026-04-24T13:00:00Z"))
    assert.equal(messages.length, 4)

    const readBackups = async () => {
        const response = await fetch(url, { headers: { Authorization: "Bearer " + token("a") } })
        assert.equal(response.status, 200)
        return response.json()
    }
    const localSchedule = (await readBackups()).schedule
    const daily = { frequency: "daily", time: "10:30", weekday: 5 }
    const dailySettings = { enabled: true, supervisorIds: ["a"], extraEmail: "", schedule: daily }
    t.mock.timers.setTime(Date.parse("2026-05-04T09:00:00Z"))
    assert.equal((await save("a", { ...dailySettings, schedule: { ...daily, time: "24:10" } })).status, 400)
    assert.equal((await save("a", dailySettings)).status, 200)
    const savedBackups = await readBackups()
    assert.deepEqual(savedBackups.schedule, localSchedule)
    assert.deepEqual(savedBackups.weeklyEmail.settings.schedule, { ...daily, timeZone: "Europe/Copenhagen" })
    await sendDueBackupEmail(new Date())
    await sendDueBackupEmail(new Date("2026-05-05T08:29:59Z"))
    assert.equal(messages.length, 4)
    await sendDueBackupEmail(new Date("2026-05-05T08:30:00Z"))
    await sendDueBackupEmail(new Date("2026-05-05T08:30:01Z"))
    assert.equal(messages.length, 5)
    assert.match(messages.at(-1).message.toString("ascii"), /filename=daily-2026-05-05T10_30\.sqlite/)

    t.mock.timers.setTime(Date.parse("2026-05-05T09:00:00Z"))
    const weekly = { frequency: "weekly", time: "16:45", weekday: 3 }
    assert.equal((await save("a", { ...dailySettings, schedule: weekly })).status, 200)
    await sendDueBackupEmail(new Date("2026-05-06T14:44:59Z"))
    assert.equal(messages.length, 5)
    await sendDueBackupEmail(new Date("2026-05-06T14:45:00Z"))
    assert.equal(messages.length, 6)
    assert.match(messages.at(-1).message.toString("ascii"), /filename=weekly-2026-05-06T16_45\.sqlite/)
})
