import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

test("Supervisors can load a compatible SQLite file and undo the replacement", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "database-upload-test-"))
    process.env.DATABASE_PATH = path.join(directory, "live.sqlite")
    process.env.JWT_SECRET = "database-file-upload-test-secret"
    const database = await import("../src/database/db.js")
    const { createToken } = await import("../src/security/jwt.js")
    const { app } = await import("../src/app.js")
    const server = app.listen(0, "127.0.0.1")
    t.after(async () => {
        await new Promise(resolve => server.close(resolve))
        database.default.close()
        fs.rmSync(directory, { recursive: true, force: true })
    })
    await new Promise(resolve => server.once("listening", resolve))
    const url = `http://127.0.0.1:${server.address().port}/database-backups`
    const original = { id: "original", email: "original@example.test", role: "SUPERVISOR" }
    const imported = { id: "imported", email: "imported@example.test", role: "SUPERVISOR" }
    const intern = { id: "intern", email: "intern@example.test", role: "INTERN" }

    function insertAccount(connection, { id, email, role }) {
        connection.prepare(`INSERT INTO user_account (id, first_name, last_name, email, password_hash, role)
            VALUES (?, 'Upload', 'Fixture', ?, 'fixture-password-hash', ?)`).run(id, email, role)
    }
    insertAccount(database.default, original)
    insertAccount(database.default, intern)
    const oldToken = createToken(original)
    const upload = (token, body) => fetch(`${url}/load`, {
        method: "POST",
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "Content-Type": "application/octet-stream"
        },
        body
    })
    const file = path.join(directory, "upload.sqlite")
    const fixture = database.openDatabase(file)
    insertAccount(fixture, imported)
    fixture.prepare("INSERT INTO project (created_by_user_id, name) VALUES (?, 'Uploaded project')").run(imported.id)
    fixture.close()
    const contents = fs.readFileSync(file)

    assert.equal((await upload(null, contents)).status, 401)
    assert.equal((await upload(createToken(intern), contents)).status, 403)
    assert.equal((await upload(oldToken, "not a database")).status, 400)
    const incompatible = database.openDatabase(file)
    incompatible.exec("CREATE TABLE unrelated (id INTEGER PRIMARY KEY)")
    incompatible.close()
    assert.equal((await upload(oldToken, fs.readFileSync(file))).status, 400)
    assert.equal(database.default.prepare("SELECT COUNT(*) FROM project").pluck().get(), 0)
    assert.equal(fs.existsSync(`${process.env.DATABASE_PATH}.backups`), false)

    const older = database.openDatabase(file)
    older.exec("DROP TABLE unrelated; DROP TABLE attendance_rejection")
    const beforeReasons = older.serialize()
    older.exec("CREATE TABLE attendance_rejection (wrong_column TEXT)")
    assert.equal((await upload(oldToken, older.serialize())).status, 400)
    older.exec("DROP TABLE attendance_rejection; DROP TABLE account_security")
    const previousVersion = older.serialize()
    older.exec("CREATE TABLE account_security (wrong_column TEXT)")
    older.close()
    assert.equal((await upload(oldToken, fs.readFileSync(file))).status, 400)

    assert.equal((await upload(oldToken, contents)).status, 200)
    assert.equal(database.default.prepare("SELECT name FROM project").pluck().get(), "Uploaded project")
    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${oldToken}` } })).status, 401)
    const newToken = createToken(imported)
    const headers = { Authorization: `Bearer ${newToken}` }
    const { backups } = await (await fetch(url, { headers })).json()
    const [undo] = backups.filter(backup => backup.type === "before-restore")
    assert.ok(undo)
    const restore = await fetch(`${url}/restore`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ id: undo.id })
    })
    assert.equal(restore.status, 200)
    assert.equal(database.default.prepare("SELECT id FROM user_account WHERE role = 'SUPERVISOR'").pluck().get(), original.id)
    assert.equal(database.default.prepare("SELECT COUNT(*) FROM project").pluck().get(), 0)
    assert.equal((await upload(createToken(original), beforeReasons)).status, 200)
    assert.equal(database.default.prepare("SELECT COUNT(*) FROM attendance_rejection").pluck().get(), 0)
    assert.equal((await upload(createToken(imported), previousVersion)).status, 200)
    assert.equal(database.default.prepare("SELECT COUNT(*) FROM attendance_rejection").pluck().get(), 0)
    assert.equal(database.default.prepare("SELECT COUNT(*) FROM account_security").pluck().get(), 0)
})
