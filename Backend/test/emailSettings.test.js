import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { parse } from "dotenv"
import { mailSettings } from "../src/services/mailTransport.js"

const script = fileURLToPath(new URL("../windows/configureEmail.mjs", import.meta.url))

test("changing mail provider preserves server settings and removes old credentials", t => {
    const cwd = mkdtempSync(join(tmpdir(), "email-settings-"))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const file = join(cwd, ".env")
    const original = "# Local settings\r\nPORT=3100\r\nJWT_SECRET=example\r\nMAIL_MODE=smtp\r\nSMTP_PASS=old\r\nSMTP_USER=old@example.test\r\n"
    writeFileSync(file, original)
    const run = input => spawnSync(process.execPath, [script], { cwd, input, encoding: "utf8" })

    const invalid = run("3\ntest@example.test\nshort\n")
    assert.equal(invalid.status, 1)
    assert.equal(readFileSync(file, "utf8"), original)
    assert.equal(run("2\n").status, 0)
    assert.deepEqual(parse(readFileSync(file)), { PORT: "3100", JWT_SECRET: "example", MAIL_MODE: "mailpit" })
    assert.equal(run("1\n").status, 0)
    assert.equal(parse(readFileSync(file)).MAIL_MODE, "off")
})

test("setup verifies the selected port and encryption before the settings are saved", () => {
    const settings = { MAIL_MODE: "smtp", SMTP_HOST: "localhost", SMTP_USER: "test", SMTP_PASS: "example", SMTP_FROM: "test@example.test" }
    const custom = mailSettings({ ...settings, SMTP_PORT: "11325" }).options
    assert.equal(custom.port, 11325)
    assert.equal(custom.requireTLS, true)
    assert.equal(custom.secure, false)
    assert.equal(mailSettings({ ...settings, SMTP_PORT: "465" }).options.secure, true)
})

test("changing network access keeps the email credentials, database path and signing key", t => {
    const cwd = mkdtempSync(join(tmpdir(), "network-settings-"))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const file = join(cwd, ".env")
    const network = fileURLToPath(new URL("../windows/configureNetwork.mjs", import.meta.url))
    const original = "PORT=3123\nDATABASE_PATH=custom.sqlite\nJWT_SECRET=example\nMAIL_MODE=smtp\nSMTP_PASS='test # value'\n"
    writeFileSync(file, original)
    for (const [answer, host] of [["y", "0.0.0.0"], ["n", "127.0.0.1"]]) {
        const result = spawnSync(process.execPath, [network], { cwd, input: answer + "\n" })
        assert.equal(result.status, 0)
        assert.deepEqual(parse(readFileSync(file)), { ...parse(original), HOST: host })
    }
})
