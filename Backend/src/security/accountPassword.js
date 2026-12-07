import db from "../database/db.js"

export function validPassword(value) {
    return typeof value === "string" && !!value.trim() && Buffer.byteLength(value, "utf8") <= 72
}

// Recheck the credentials after hashing. Only one concurrent change can succeed.
export const replacePassword = db.transaction((id, oldHash, newHash, resetHash = null) => {
    if (resetHash && !db.prepare(`
        SELECT 1 FROM account_security WHERE user_id = ? AND reset_hash = ? AND expires_at > ?
    `).get(id, resetHash, new Date().toISOString())) return false

    const result = db.prepare(`
        UPDATE user_account SET password_hash = ?
        WHERE id = ? AND is_enabled = 1 AND password_hash = ?
    `).run(newHash, id, oldHash)
    if (!result.changes) return false

    db.prepare(`
        INSERT INTO account_security (user_id, session_version) VALUES (?, 1)
        ON CONFLICT(user_id) DO UPDATE SET session_version = session_version + 1,
            reset_hash = NULL, expires_at = NULL, requested_at = NULL
    `).run(id)
    return true
}).immediate
