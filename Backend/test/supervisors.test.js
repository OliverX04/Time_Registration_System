import nodemailer from "nodemailer"

import test, { before, after } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { hashPassword, comparePassword } from "../src/security/password.js"

const invitationRoute = "/supervisors/invitations"
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "supervisors-test-"))
const databasePath = path.join(tempDir, "database.sqlite")
const password = "test-password"

let db
let server
let baseUrl
let supervisorToken
let internToken

before(async () => {
    process.env.MAIL_MODE = "off"
    process.env.APP_BASE_URL = ""
    process.env.DATABASE_PATH = databasePath
    process.env.JWT_SECRET = "supervisor-tests-only-secret"

    db = (await import("../src/database/db.js")).default
    const { app } = await import("../src/app.js")

    const insertAccount = db.prepare(`
        INSERT INTO user_account (
            first_name, last_name, email, password_hash, role, is_enabled
        ) VALUES (?, ?, ?, ?, ?, ?)
    `)

    const passwordHash = await hashPassword(password)

    insertAccount.run(
        "Existing", "Supervisor", "existing@example.com",
        passwordHash, "SUPERVISOR", 1
    )

    insertAccount.run(
        "Test", "Intern", "intern@example.com",
        passwordHash, "INTERN", 1
    )

    server = app.listen(0, "127.0.0.1")
    await new Promise(resolve => server.once("listening", resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`

    const supervisorLogin = await request("/login", {
        email: "existing@example.com", password
    })
    supervisorToken = supervisorLogin.response.headers.get("Authorization")

    const internLogin = await request("/login", {
        email: "intern@example.com", password
    })
    internToken = internLogin.response.headers.get("Authorization")
})

after(async () => {
    if (server) {
        await new Promise(resolve => server.close(resolve))
    }
    db?.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
})

async function request(route, input, authorization) {
    const response = await fetch(`${baseUrl}${route}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(authorization && { Authorization: authorization })
        },
        body: JSON.stringify(input)
    })

    return { response, body: await response.json() }
}

function registration(email = "new-supervisor@example.com") {
    return {
        firstName: "New",
        lastName: "Supervisor",
        email
    }
}

test("unauthenticated users cannot register Supervisors", async () => {
    const result = await request(invitationRoute, registration())
    assert.equal(result.response.status, 401)
})

test("Interns cannot register Supervisors", async () => {
    const result = await request(invitationRoute, registration(), internToken)
    assert.equal(result.response.status, 403)
})

test("a Supervisor issues a private link and the recipient creates the account once", async () => {
    const result = await request(
        invitationRoute,
        registration(" NEW-SUPERVISOR@Example.com "),
        supervisorToken
    )

    assert.equal(result.response.status, 201)
    assert.equal(result.response.headers.get("cache-control"), "no-store")
    const invitation = db.prepare("SELECT * FROM supervisor_invitation WHERE email = ?").get("new-supervisor@example.com")
    assert.equal(invitation.token_hash, createHash("sha256").update(result.body.token).digest("hex"))
    assert.equal(invitation.used_at, null)
    assert.ok(Date.parse(invitation.expires_at) > Date.now())
    assert.equal(db.prepare("SELECT id FROM user_account WHERE email = ?").get(invitation.email), undefined)

    const check = () => request(`${invitationRoute}/check`, { token: result.body.token })
    const preview = await check()
    assert.equal(preview.response.status, 200)
    assert.equal(preview.response.headers.get("cache-control"), "no-store")
    assert.deepEqual(preview.body, { emailHint: "n…@example.com" })

    const accept = () => request(`${invitationRoute}/accept`, { token: result.body.token, password })
    const responses = await Promise.all([accept(), accept()])
    assert.deepEqual(responses.map(item => item.response.status).sort(), [201, 410])
    assert.equal((await check()).response.status, 410)
    assert.ok(db.prepare("SELECT used_at FROM supervisor_invitation WHERE email = ?").pluck().get(invitation.email))

    const account = db.prepare(
        "SELECT * FROM user_account WHERE email = ?"
    ).get("new-supervisor@example.com")

    assert.ok(account)
    assert.equal(account.first_name, "New")
    assert.equal(account.last_name, "Supervisor")
    assert.equal(account.role, "SUPERVISOR")
    assert.equal(account.is_enabled, 1)
    assert.notEqual(account.password_hash, password)
    assert.equal(await comparePassword(password, account.password_hash), true)

    const login = await request("/login", {
        email: "new-supervisor@example.com",
        password
    })

    assert.equal(login.response.status, 200)
    assert.equal(login.body.user.role, "SUPERVISOR")
})

test("duplicate Supervisor emails are rejected", async () => {
    const result = await request(
        invitationRoute,
        registration("NEW-SUPERVISOR@example.com"),
        supervisorToken
    )

    assert.equal(result.response.status, 409)
})

test("reissuing an invitation replaces the old link and expired links cannot be accepted", async () => {
    const details = registration("replacement@example.com")
    const first = await request(invitationRoute, details, supervisorToken)
    const second = await request(invitationRoute, details, supervisorToken)
    assert.equal(first.response.status, 201)
    assert.equal(second.response.status, 201)
    assert.notEqual(first.body.token, second.body.token)
    const accept = token => request(`${invitationRoute}/accept`, { token, password })
    assert.equal((await accept(first.body.token)).response.status, 410)

    db.prepare("UPDATE supervisor_invitation SET expires_at = ? WHERE email = ?").run("2000-01-01T00:00:00.000Z", details.email)
    const expired = await request(`${invitationRoute}/check`, { token: second.body.token })
    const invalid = await request(`${invitationRoute}/check`, { token: "invalid" })
    assert.equal(expired.response.status, 410)
    assert.equal(invalid.response.status, 410)
    assert.deepEqual(expired.body, invalid.body)
    assert.equal((await accept(second.body.token)).response.status, 410)
    assert.equal(db.prepare("SELECT id FROM user_account WHERE email = ?").get(details.email), undefined)
})

test("a live invitation reserves its email until it expires", async () => {
    const details = registration("later-intern@example.com")
    const issued = await request(invitationRoute, details, supervisorToken)
    assert.equal(issued.response.status, 201)
    assert.equal((await request("/signup", { ...details, password })).response.status, 409)
    const token = issued.body.token
    assert.equal((await request(invitationRoute + "/accept", { token, password: "   " })).response.status, 400)
    assert.equal((await request(invitationRoute + "/check", { token })).response.status, 200)
    db.prepare("UPDATE supervisor_invitation SET expires_at = ? WHERE email = ?").run("2000-01-01T00:00:00.000Z", details.email)
    assert.equal((await request("/signup", { ...details, password })).response.status, 201)
    assert.equal((await request(invitationRoute + "/accept", { token, password })).response.status, 410)
    assert.equal(db.prepare("SELECT role FROM user_account WHERE email = ?").pluck().get(details.email), "INTERN")
})

test("only a Supervisor can see whether this installation is local", async () => {
    const url = baseUrl + "/supervisors/network-links"
    assert.equal((await fetch(url)).status, 401)
    assert.equal((await fetch(url, { headers: { Authorization: internToken } })).status, 403)
    const response = await fetch(url, { headers: { Authorization: supervisorToken } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { localOnly: true, links: [] })
})

test("invitations use the server address and keep the same private link if sending fails", async t => {
    process.env.MAIL_MODE = "mailpit"
    t.after(() => { process.env.MAIL_MODE = "off" })
    const messages = []
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(message) {
            if (messages.length) throw new Error("Mail unavailable")
            messages.push(message)
        }
    }))
    const issue = (email, options = {}) => request(invitationRoute, { ...registration(email), ...options }, supervisorToken)
    const sent = await issue("sent@example.test")
    assert.equal(sent.body.delivery, "mailpit")
    assert.equal(messages[0].to.address, sent.body.email)
    assert.ok(messages[0].text.includes(baseUrl + "/accept-invitation#" + sent.body.token))

    const failed = await issue("fallback@example.test")
    assert.equal(failed.body.delivery, "failed")
    assert.equal((await request(invitationRoute + "/check", { token: failed.body.token })).response.status, 200)
    const manual = await issue("manual@example.test", { sendEmail: false })
    assert.equal(manual.body.delivery, "manual")
    const unknown = await issue("other@example.test", { origin: "https://unrelated.example" })
    assert.equal(unknown.body.delivery, "unavailable")
    assert.equal(unknown.body.origin, null)
    assert.equal(messages.length, 1)
})

test("SMTP sends invitations and reset links when only this PC can open the app", async t => {
    Object.assign(process.env, {
        MAIL_MODE: "smtp", SMTP_HOST: "smtp.example.test", SMTP_PORT: "587",
        SMTP_USER: "test", SMTP_PASS: "test", SMTP_FROM: "sender@example.test"
    })
    t.after(() => { process.env.MAIL_MODE = "off" })
    const messages = []
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(message) { messages.push(message) }
    }))

    const options = await fetch(baseUrl + "/supervisors/invitation-options", {
        headers: { Authorization: supervisorToken }
    }).then(response => response.json())
    assert.equal(options.mode, "smtp")
    assert.equal(options.origins[0].url, baseUrl)

    const invite = await request(invitationRoute, registration("local@example.test"), supervisorToken)
    assert.equal(invite.body.delivery, "sent")
    assert.ok(messages[0].text.includes(baseUrl + "/accept-invitation#" + invite.body.token))

    const reset = await request("/account/forgot-password", {
        email: "existing@example.com", origin: "https://untrusted.example"
    })
    assert.equal(reset.response.status, 200)
    assert.match(reset.body.message, /PC running Time Registration/)
    assert.ok(messages[1].text.includes(baseUrl + "/reset-password#"))
    for (const message of messages) {
        assert.match(message.text, /only on the PC running Time Registration/)
        assert.doesNotMatch(message.text, /untrusted.example/)
    }
})

test("disabled Supervisors cannot register another Supervisor", async () => {
    db.prepare(
        "UPDATE user_account SET is_enabled = 0 WHERE email = ?"
    ).run("existing@example.com")

    const result = await request(
        invitationRoute,
        registration("another@example.com"),
        supervisorToken
    )

    assert.equal(result.response.status, 403)
})
