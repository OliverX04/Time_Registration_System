import express from "express"
import { createHash, randomBytes } from "node:crypto"
import db from "../database/db.js"
import { trackDatabaseWork } from "../database/pendingWork.js"
import { hashPassword } from "../security/password.js"
import { replacePassword } from "../security/accountPassword.js"
import { accountOrigins, isLocalOrigin, openingInstructions, selectOrigin } from "../services/accountLinks.js"
import { sendEmail } from "../services/emailService.js"
import { mailSettings } from "../services/mailTransport.js"
import { validateEmail, validPassword } from "../validation/accounts.js"

export const recoveryRouter = express.Router()
const invalid = { error: "This link has expired or has already been used. Request a new one." }
const unavailable = { error: "Password recovery is unavailable. Ask a Supervisor to check email and the application address." }
const requests = new Map()

function allowRequest(address) {
    const now = Date.now()
    for (const [key, entry] of requests) {
        if (entry.until <= now) requests.delete(key)
    }
    const entry = requests.get(address) ?? { count: 0, until: now + 600000 }
    requests.set(address, entry)
    return ++entry.count <= 10
}

function digest(token) {
    return createHash("sha256").update(token).digest("hex")
}

// Public login screens only need to know whether a reset can be requested.
recoveryRouter.get("/recovery-status", (req, res) => {
    const mail = mailSettings()
    res.set("Cache-Control", "no-store").json({
        available: Boolean(mail.options),
        localInbox: mail.mode === "mailpit"
    })
})

recoveryRouter.post("/forgot-password", trackDatabaseWork(async (req, res) => {
    const errors = {}
    const email = validateEmail(req.body?.email, errors)
    if (errors.email) return res.status(400).json({ error: errors.email })
    if (!allowRequest(req.socket.remoteAddress)) {
        return res.status(429).json({ error: "Too many requests. Try again in ten minutes." })
    }
    const mail = mailSettings()
    if (!mail.options) return res.status(503).json(unavailable)
    const origins = await accountOrigins(req.socket.server)
    const origin = selectOrigin(origins, req.body.origin) ?? selectOrigin(origins)
    if (!origin) return res.status(503).json(unavailable)

    // Respond before contacting the mail server so delivery cannot reveal account membership.
    const message = "If this address belongs to an enabled account, check your inbox for a link valid for 30 minutes."
    const inbox = mail.mode === "mailpit" ? " Test messages go to Mailpit." : ""
    const local = isLocalOrigin(origin) ? " Open the link on the PC running Time Registration." : ""
    res.json({ message: message + inbox + local })

    const user = db.prepare("SELECT id FROM user_account WHERE email = ? AND is_enabled = 1").get(email)
    if (!user) return
    const token = randomBytes(32).toString("base64url")
    const hash = digest(token)
    const now = Date.now()
    const result = db.prepare(`
        INSERT INTO account_security (user_id, reset_hash, expires_at, requested_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET reset_hash = excluded.reset_hash,
            expires_at = excluded.expires_at, requested_at = excluded.requested_at
        WHERE requested_at IS NULL OR requested_at <= ?
    `).run(user.id, hash, new Date(now + 1800000).toISOString(),
        new Date(now).toISOString(), new Date(now - 60000).toISOString())
    if (!result.changes) return

    try {
        await sendEmail(email, "Reset your Time Registration password", [
            openingInstructions(origin),
            "Use this private link to choose a new password:",
            origin + "/reset-password#" + token,
            "",
            "It works once and expires in 30 minutes. Only the newest link works.",
            "If you did not request a password reset, ignore this email. Your password has not changed."
        ].join("\n"))
    } catch {
        db.prepare("UPDATE account_security SET reset_hash = NULL, expires_at = NULL WHERE reset_hash = ?").run(hash)
        console.warn("Password recovery email failed. Check the outgoing mail settings.")
    }
}))

function findAccount(token) {
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null
    return db.prepare(`
        SELECT u.id, u.password_hash, s.reset_hash
        FROM account_security s JOIN user_account u ON u.id = s.user_id
        WHERE s.reset_hash = ? AND s.expires_at > ? AND u.is_enabled = 1
    `).get(digest(token), new Date().toISOString())
}

recoveryRouter.post("/reset-password/check", (req, res) => {
    if (!findAccount(req.body?.token)) return res.status(410).json(invalid)
    res.json({ valid: true })
})

recoveryRouter.post("/reset-password", trackDatabaseWork(async (req, res) => {
    const user = findAccount(req.body?.token)
    if (!user) return res.status(410).json(invalid)
    if (!validPassword(req.body.newPassword)) {
        return res.status(400).json({ error: "Enter a non-blank password of at most 72 UTF-8 bytes." })
    }
    const hash = await hashPassword(req.body.newPassword)
    if (!replacePassword(user.id, user.password_hash, hash, user.reset_hash)) {
        return res.status(410).json(invalid)
    }
    res.json({ message: "Password changed. Sign in with your new password." })
}))
