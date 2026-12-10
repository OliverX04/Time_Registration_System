import test from "node:test"
import assert from "node:assert/strict"
import childProcess from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import os from "node:os"
import { join } from "node:path"
import nodemailer from "nodemailer"
import { hashPassword } from "../src/security/password.js"

test("the Windows host can reset its password when two LAN addresses are available", async t => {
    const dir = mkdtempSync(join(os.tmpdir(), "recovery-local-"))
    process.env.DATABASE_PATH = join(dir, "test.sqlite")
    process.env.JWT_SECRET = "local-recovery-test"
    process.env.MAIL_MODE = "mailpit"
    process.env.APP_BASE_URL = ""

    t.mock.method(os, "networkInterfaces", () => ({
        "Wi-Fi": [{ address: "192.168.10.2" }],
        Ethernet: [{ address: "192.168.20.2" }]
    }))
    const execFile = childProcess.execFile
    // Replace the Windows adapter probe without retaining execFile's custom promisifier.
    childProcess.execFile = (_file, _args, _options, callback) => {
        queueMicrotask(() => callback(null, "Wi-Fi\r\nEthernet\r\n", ""))
    }
    syncBuiltinESMExports()
    t.after(() => {
        t.mock.restoreAll()
        childProcess.execFile = execFile
        syncBuiltinESMExports()
    })

    const { app } = await import("../src/app.js")
    const { accountOrigins } = await import("../src/services/accountLinks.js")
    const { default: db } = await import("../src/database/db.js")
    const inbox = []
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(mail) { inbox.push(mail) }
    }))

    const server = app.listen(0, "0.0.0.0")
    await once(server, "listening")
    t.after(async () => {
        await new Promise(resolve => server.close(resolve))
        db.close()
        rmSync(dir, { recursive: true, force: true })
    })
    const port = server.address().port
    const local = `http://127.0.0.1:${port}`
    assert.deepEqual((await accountOrigins(server)).map(item => item.url), [
        `http://192.168.10.2:${port}`, `http://192.168.20.2:${port}`
    ])

    const email = "staff@example.test"
    db.prepare(`
        INSERT INTO user_account (id, first_name, last_name, email, password_hash, role)
        VALUES ('staff', 'Test', 'User', ?, ?, 'SUPERVISOR')
    `).run(email, await hashPassword("original"))
    const post = (url, body) => fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    })
    const request = origin => post(local + "/account/forgot-password", { email, origin })
    const resetLink = () => new URL(inbox.at(-1).text.split("\n").find(line => line.includes("/reset-password#")))

    const response = await request(local)
    assert.equal(response.status, 200)
    assert.match((await response.json()).message, /Open the link on the PC running Time Registration/)
    const link = resetLink()
    assert.equal(link.origin, local)
    assert.equal(link.pathname, "/reset-password")
    assert.equal((await post(link.origin + "/account/reset-password", {
        token: link.hash.slice(1), newPassword: "updated"
    })).status, 200)
    assert.equal((await post(local + "/login", { email, password: "updated" })).status, 200)

    assert.equal((await request(`http://127.0.0.1:${port === 3100 ? 3101 : 3100}`)).status, 503)
    assert.equal(inbox.length, 1)

    const lan = `http://192.168.20.2:${port}`
    assert.equal((await request(lan)).status, 200)
    assert.equal(resetLink().origin, lan)

    db.exec("UPDATE account_security SET requested_at = NULL")
    process.env.APP_BASE_URL = "https://school.example.test"
    assert.equal((await request(local)).status, 200)
    assert.equal(resetLink().origin, "https://school.example.test")
})
