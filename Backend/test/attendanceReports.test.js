import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { copenhagenTimestamp } from "../src/validation/internshipDates.js"
import { runMigrations } from "../src/database/migrations.js"

test("the report uses the local cut-off even when the clocks change", () => {
    assert.equal(copenhagenTimestamp("2026-03-29", "09:00"), "2026-03-29T07:00:00.000Z")
    assert.equal(copenhagenTimestamp("2026-10-25", "09:00"), "2026-10-25T08:00:00.000Z")
})

test("Supervisors can preview missing check-ins, including before enabling reports", async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reports-test-"))
    process.env.DATABASE_PATH = path.join(dir, "test.sqlite")
    process.env.JWT_SECRET = "reports-test"
    const { default: db } = await import("../src/database/db.js")
    const { app } = await import("../src/app.js")
    const { createToken } = await import("../src/security/jwt.js")
    const server = app.listen(0, "127.0.0.1")
    t.after(async () => {
        await new Promise(resolve => server.close(resolve))
        db.close()
        fs.rmSync(dir, { recursive: true, force: true })
    })
    await new Promise(resolve => server.once("listening", resolve))

    db.exec(`
        INSERT INTO user_account (id, first_name, last_name, email, password_hash, role, is_enabled) VALUES
            ('sam', 'Sam', 'A', 'sam@example.com', '-', 'SUPERVISOR', 1),
            ('pat', 'Pat', 'B', 'pat@example.com', '-', 'SUPERVISOR', 0),
            ('mia', 'Mia', 'C', 'mia@example.com', '-', 'INTERN', 1),
            ('jo', 'Jo', 'D', 'jo@example.com', '-', 'INTERN', 1);
        INSERT INTO internship (id, intern_id, started_at, ended_at) VALUES
            ('a', 'mia', '2026-06-01T00:00:00Z', NULL),
            ('b', 'jo', '2026-06-01T00:00:00Z', '2026-06-09T07:00:00Z');
        INSERT INTO attendance_session (internship_id, checked_in_at) VALUES
            ('a', '2026-06-08T07:00:00Z'),
            ('b', '2026-06-08T07:00:01Z'),
            ('a', '2026-06-08T22:00:00Z');
    `)

    async function request(route = "", body, id = "sam", status = 200) {
        const user = db.prepare("SELECT id, email, role FROM user_account WHERE id = ?").get(id)
        const response = await fetch(`http://127.0.0.1:${server.address().port}/attendance-reports${route}`, {
            method: body ? "PUT" : "GET",
            headers: { Authorization: `Bearer ${createToken(user)}`, "Content-Type": "application/json" },
            body: JSON.stringify(body)
        })
        assert.equal(response.status, status)
        return response.json()
    }

    const { settings, recipients, testRecipient } = await request()
    assert.deepEqual(recipients, ["sam@example.com"])
    assert.equal(testRecipient, "sam@example.com")
    assert.equal(settings.enabled, false)
    assert.deepEqual((await request("/preview?date=2026-06-08")).missing, [{ firstName: "Jo", lastName: "D" }])
    assert.deepEqual((await request("/preview?date=2026-06-09")).missing, [])
    assert.ok((await request("/preview?date=2026-06-07")).skipReason)
    await request("", undefined, "mia", 403)
    await request("", { ...settings, cutoff: "25:00" }, "sam", 400)
    await request("/preview?date=2026-02-30", undefined, "sam", 400)

    // Simulate a database that already has the original single-recipient table.
    db.exec(`
        ALTER TABLE report_schedule DROP COLUMN enabled;
        ALTER TABLE report_schedule DROP COLUMN weekdays;
        ALTER TABLE report_schedule DROP COLUMN skips;
        INSERT INTO report_schedule (configured_by_user_id, recipient_email, send_at)
        VALUES ('sam', 'old@example.com', '08:30');
    `)
    runMigrations(db)
    assert.equal((await request()).settings.cutoff, "08:30")
    const skips = [{ from: "2026-06-05", to: "2026-06-08", reason: "School closed" }]
    await request("", { ...settings, enabled: true, skips })
    assert.deepEqual((await request()).settings.skips, skips)
    assert.equal((await request("/preview?date=2026-06-08")).skipReason, "School closed")
})
