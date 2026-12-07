import { accountOrigins, configuredOrigin, selectOrigin } from "../services/accountLinks.js"
import { sendInvitation } from "../services/emailService.js"
import { mailSettings } from "../services/mailTransport.js"
import { getNetworkLinks } from "../services/networkLinks.js"
import { createHash, randomBytes } from "node:crypto"
import express from "express"
import db from "../database/db.js"
import { trackDatabaseWork } from "../database/pendingWork.js"
import { requireAuth } from "../security/requireAuth.js"
import { hashPassword } from "../security/password.js"
import { validateAccountDetails } from "../validation/accounts.js"

export const supervisorsRouter = express.Router()
const invitationLifetime = 24 * 60 * 60 * 1000
const unavailable = { error: "This invitation is unavailable. Ask a Supervisor for a new link." }
const existingAccount = { error: "An account with this email already exists." }

function tokenHash(token) {
    return createHash("sha256").update(token).digest("hex")
}

function hashFromLink(token) {
    return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token) ? tokenHash(token) : null
}

function pendingInvitation(hash) {
    return db.prepare(`
        SELECT i.first_name, i.last_name, i.email FROM supervisor_invitation i
        JOIN user_account issuer ON issuer.id = i.issued_by_user_id
        WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?
          AND issuer.role = 'SUPERVISOR' AND issuer.is_enabled = 1
    `).get(hash, new Date().toISOString())
}

function requireSupervisor(req, res, next) {
    res.set("Cache-Control", "no-store")
    const supervisor = db.prepare("SELECT 1 FROM user_account WHERE id = ? AND role = 'SUPERVISOR' AND is_enabled = 1").get(req.user.id)
    if (!supervisor) return res.status(403).json({ error: "Supervisor access required." })
    next()
}

supervisorsRouter.get("/network-links", requireAuth, requireSupervisor, async (req, res) => {
    const configured = configuredOrigin()
    if (configured) return res.json({ localOnly: false, links: [{ name: "Application", url: configured + "/login" }] })

    // Only the host needs adapter discovery. Other devices already have a working address.
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress)) {
        return res.json({ links: [], localOnly: false })
    }
    const { address, port } = req.socket.server.address()
    const localOnly = ["127.0.0.1", "::1"].includes(address)
    res.json({ localOnly, links: localOnly ? [] : await getNetworkLinks(address, port) })
})

supervisorsRouter.get("/invitation-options", requireAuth, requireSupervisor, async (req, res) => {
    const { mode, options } = mailSettings()
    const origins = options ? await accountOrigins(req.socket.server) : []
    res.json({ mode: options ? mode : "off", origins })
})

supervisorsRouter.post("/invitations", requireAuth, requireSupervisor, trackDatabaseWork(async (req, res) => {
    const { values, fieldErrors } = validateAccountDetails(req.body)
    if (Object.keys(fieldErrors).length) return res.status(400).json({ error: "Check the highlighted fields.", fieldErrors })
    const { mode, options } = mailSettings()
    const automatic = req.body.sendEmail !== false && Boolean(options)
    const origins = automatic || req.body.origin ? await accountOrigins(req.socket.server) : []
    const origin = selectOrigin(origins, req.body.origin)
    if (db.prepare("SELECT 1 FROM user_account WHERE email = ?").get(values.email)) {
        return res.status(409).json({ ...existingAccount, fieldErrors: { email: existingAccount.error } })
    }

    const token = randomBytes(32).toString("base64url")
    const expiresAt = new Date(Date.now() + invitationLifetime).toISOString()
    db.prepare(`
        INSERT INTO supervisor_invitation (issued_by_user_id, first_name, last_name, email, token_hash, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET issued_by_user_id = excluded.issued_by_user_id,
            first_name = excluded.first_name, last_name = excluded.last_name, token_hash = excluded.token_hash,
            expires_at = excluded.expires_at, used_at = NULL
    `).run(req.user.id, values.firstName, values.lastName, values.email, tokenHash(token), expiresAt)
    // The invitation remains usable even if the mail provider is unavailable.
    let delivery = automatic ? "unavailable" : "manual"
    if (automatic && origin) {
        try {
            await sendInvitation(values.email, origin, token)
            delivery = mode === "mailpit" ? "mailpit" : "sent"
        } catch {
            delivery = "failed"
        }
    }
    res.status(201).json({ email: values.email, token, expiresAt, delivery, origin })
}))

supervisorsRouter.post("/invitations/check", (req, res) => {
    res.set("Cache-Control", "no-store")
    const hash = hashFromLink(req.body?.token)
    const invitation = hash && pendingInvitation(hash)
    if (!invitation || db.prepare("SELECT 1 FROM user_account WHERE email = ?").get(invitation.email)) {
        return res.status(410).json(unavailable)
    }
    const [name, domain] = invitation.email.split("@")
    res.json({ emailHint: `${name[0]}…@${domain}` })
})

supervisorsRouter.post("/invitations/accept", trackDatabaseWork(async (req, res) => {
    res.set("Cache-Control", "no-store")
    const { token, password } = req.body ?? {}
    const hash = hashFromLink(token)
    if (!hash || !pendingInvitation(hash)) return res.status(410).json(unavailable)
    if (typeof password !== "string" || !password.length || Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).json({ error: "Enter a password of up to 72 UTF-8 bytes." })
    }

    const passwordHash = await hashPassword(password)
    const result = db.transaction(() => {
        // The link may have expired, been replaced or been used during password hashing.
        const invitation = pendingInvitation(hash)
        if (!invitation) return { status: 410, body: unavailable }
        if (db.prepare("SELECT 1 FROM user_account WHERE email = ?").get(invitation.email)) {
            return { status: 409, body: existingAccount }
        }
        db.prepare(`
            INSERT INTO user_account (first_name, last_name, email, password_hash, role, is_enabled)
            VALUES (?, ?, ?, ?, 'SUPERVISOR', 1)
        `).run(invitation.first_name, invitation.last_name, invitation.email, passwordHash)
        db.prepare("UPDATE supervisor_invitation SET used_at = ? WHERE token_hash = ?").run(new Date().toISOString(), hash)
        return { status: 201, body: { email: invitation.email } }
    }).immediate()
    res.status(result.status).json(result.body)
}))
