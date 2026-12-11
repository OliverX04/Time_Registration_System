import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { once } from "node:events"
import nodemailer from "nodemailer"
import { hashPassword } from "../src/security/password.js"

test("recovery keeps account details private and consumes each reset link once", async t => {
    const dir = mkdtempSync(join(tmpdir(), "recovery-"))
    process.env.DATABASE_PATH = join(dir, "test.sqlite")
    process.env.JWT_SECRET = "local-recovery-test"
    process.env.MAIL_MODE = "mailpit"
    process.env.APP_BASE_URL = "https://school.example.test"
    const { app } = await import("../src/app.js")
    const { default: db } = await import("../src/database/db.js")
    const { createToken, verifyToken } = await import("../src/security/jwt.js")
    const inbox = []
    let offline = false
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(mail) {
            if (offline) throw new Error("offline")
            inbox.push(mail)
        }
    }))
    const server = app.listen(0, "127.0.0.1")
    await once(server, "listening")
    t.after(async () => {
        await new Promise(resolve => server.close(resolve))
        db.close()
        rmSync(dir, { recursive: true, force: true })
    })
    const insert = db.prepare(`
        INSERT INTO user_account (id, first_name, last_name, email, password_hash, role, is_enabled)
        VALUES (?, 'Test', 'User', ?, ?, ?, ?)
    `)
    const hash = await hashPassword("original")
    const email = "intern@example.test"
    insert.run("one", email, hash, "INTERN", 1)
    insert.run("two", "staff@example.test", hash, "SUPERVISOR", 1)
    insert.run("three", "disabled@example.test", hash, "INTERN", 0)
    const original = createToken({ id: "one" })
    const other = createToken({ id: "two" })
    const post = (path, body, token) => fetch("http://127.0.0.1:" + server.address().port + path, {
        method: "POST", body: JSON.stringify(body),
        headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) }
    })
    const request = email => post("/account/forgot-password", { email, origin: "https://wrong.example.test" })
    const check = token => post("/account/reset-password/check", { token })
    const reset = (token, newPassword) => post("/account/reset-password", { token, newPassword })
    const latest = () => inbox.at(-1).text.match(/https:\/\/school\.example\.test\/reset-password#([\w-]+)/)[1]
    const waitElapsed = () => db.exec("UPDATE account_security SET requested_at = NULL")

    const status = async () => (await fetch("http://127.0.0.1:" + server.address().port + "/account/recovery-status")).json()
    assert.deepEqual(await status(), { available: true, localInbox: true })
    const reply = await (await request(email.toUpperCase())).json()
    assert.deepEqual(await (await request("unknown@example.test")).json(), reply)
    assert.deepEqual(await (await request("disabled@example.test")).json(), reply)
    await request(email)
    assert.equal(inbox.length, 1)
    assert.equal(inbox[0].to.address, email)
    const first = latest()
    assert.ok(!JSON.stringify(reply).includes(first))
    assert.notEqual(db.prepare("SELECT reset_hash FROM account_security").pluck().get(), first)
    assert.equal((await check(first)).status, 200)
    waitElapsed()
    await request(email)
    assert.equal((await check(first)).status, 410)
    db.exec("UPDATE account_security SET expires_at = '2000-01-01'")
    assert.equal((await reset(latest(), "late")).status, 410)
    waitElapsed()
    await request(email)
    const token = latest()
    assert.equal((await reset(token, " ")).status, 400)
    const results = await Promise.all([reset(token, "changed"), reset(token, "changed")])
    assert.deepEqual(results.map(r => r.status).sort(), [200, 410])
    assert.equal((await check(token)).status, 410)
    assert.throws(() => verifyToken(original))
    assert.equal(verifyToken(other).id, "two")
    assert.equal((await post("/login", { email, password: "original" })).status, 401)
    assert.equal((await post("/login", { email, password: "changed" })).status, 200)

    await request("staff@example.test")
    assert.equal((await check(latest())).status, 200)
    assert.equal((await post("/account/password", { currentPassword: "original", newPassword: "different" }, other)).status, 200)
    assert.equal((await check(latest())).status, 410)
    offline = true
    assert.deepEqual(await (await request(email)).json(), reply)
    assert.equal(db.prepare("SELECT reset_hash FROM account_security WHERE user_id = 'one'").pluck().get(), null)
    process.env.MAIL_MODE = "off"
    assert.deepEqual(await status(), { available: false, localInbox: false })
    assert.equal((await request(email)).status, 503)
})
