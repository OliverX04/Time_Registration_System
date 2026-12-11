import express from "express"
import db from "../database/db.js"
import { trackDatabaseWork } from "../database/pendingWork.js"
import { hashPassword } from "../security/password.js"
import { validateRegistration } from "../validation/accounts.js"

export const signupRouter = express.Router()

signupRouter.post("/", trackDatabaseWork(async (req, res) => {
    const { values, fieldErrors } = validateRegistration(req.body)

    if (Object.keys(fieldErrors).length) {
        return res.status(400).send({
            error: "Please correct the registration fields.",
            fieldErrors
        })
    }

    const conflict = findConflict(values)
    if (conflict) return res.status(409).send(conflict)

    const passwordHash = await hashPassword(values.password)
    const blocked = registerIntern(values, passwordHash)
    if (blocked) return res.status(409).send(blocked)
    res.status(201).send({ message: "User created!" })
}))

function findConflict({ email }) {
    if (db.prepare("SELECT id FROM user_account WHERE email = ?").get(email)) {
        return {
            error: "An account with these details already exists.",
            fieldErrors: { email: "This email address is already registered." }
        }
    }
    const invitation = db.prepare(`
        SELECT 1 FROM supervisor_invitation i
        JOIN user_account issuer ON issuer.id = i.issued_by_user_id
        WHERE i.email = ? AND i.used_at IS NULL AND i.expires_at > ?
          AND issuer.is_enabled = 1 AND issuer.role = 'SUPERVISOR'
    `).get(email, new Date().toISOString())
    if (invitation) {
        return {
            error: "This address has an invitation.",
            fieldErrors: { email: "Use your invitation link or ask a Supervisor for help." }
        }
    }
}

const registerIntern = db.transaction((values, passwordHash) => {
    // A registration or invitation may have arrived while hashing the password.
    const conflict = findConflict(values)
    if (conflict) return conflict
    db.prepare(`
        INSERT INTO user_account (first_name, last_name, email, password_hash, role, is_enabled)
        VALUES (?, ?, ?, ?, 'INTERN', 0)
    `).run(values.firstName, values.lastName, values.email, passwordHash)
}).immediate
