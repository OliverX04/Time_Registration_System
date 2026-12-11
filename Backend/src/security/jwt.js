import jwt from "jsonwebtoken"
import db from "../database/db.js"
import "dotenv/config"

function sessionRevision() {
    return db.prepare("SELECT value FROM session_revision WHERE singleton = 1").pluck().get()
}

function sessionVersion(id) {
    return db.prepare("SELECT session_version FROM account_security WHERE user_id = ?").pluck().get(id) ?? 0
}

export function createToken(user) {
    const token = jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role,
            revision: sessionRevision(),
            version: user.session_version ?? sessionVersion(user.id)
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    )

    return token
}

export function verifyToken(token) {
    const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET
    )

    if (decoded.revision !== sessionRevision()) {
        throw new Error("The database has been restored since this login.")
    }
    if ((decoded.version ?? 0) !== sessionVersion(decoded.id)) {
        throw new Error("This session has ended. Sign in again.")
    }
    return decoded
}
