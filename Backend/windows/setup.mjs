import { randomBytes } from "node:crypto"
import { existsSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { Writable } from "node:stream"
import { spawnSync } from "node:child_process"
import { validateRegistration } from "../src/validation/accounts.js"

// Keep password input out of the console, command history and configuration file.
let hidden = false
const output = new Writable({
    write(chunk, encoding, done) {
        if (!hidden) process.stdout.write(chunk)
        done()
    }
})
const input = createInterface({
    input: process.stdin, output, terminal: Boolean(process.stdin.isTTY), historySize: 0
})
input.on("SIGINT", () => input.close())
const lines = input[Symbol.asyncIterator]()

async function ask(label, password = false) {
    process.stdout.write(label + " ")
    hidden = password
    const line = await lines.next()
    hidden = false
    if (password) console.log()
    if (line.done) throw new Error("Setup cancelled.")
    return line.value
}

async function yes(label) {
    while (true) {
        const answer = (await ask(label + " [y/N]")).trim().toLowerCase()
        if (["y", "yes"].includes(answer)) return true
        if (["", "n", "no"].includes(answer)) return false
        console.log("Enter y or n.")
    }
}

async function configure() {
    if (existsSync(".env")) {
        console.log("Keeping the existing Backend/.env settings.")
        return
    }
    console.log("Use test accounts on a trusted network. The demo uses HTTP.")
    const share = await yes("Allow other devices on the local network to connect?")
    const mail = await yes("Use Mailpit for local test emails?")
    writeFileSync(".env", [
        "JWT_SECRET=" + randomBytes(32).toString("hex"),
        "HOST=" + (share ? "0.0.0.0" : "127.0.0.1"),
        "PORT=3100",
        "MAIL_MODE=" + (mail ? "mailpit" : "off"),
        ""
    ].join("\n"), { flag: "wx" })
    if (mail) console.log("Run Start Mailpit.cmd separately before testing email.")
}

async function createSupervisor() {
    console.log("Create the first Supervisor. Password input will be invisible.")
    while (true) {
        const firstName = await ask("First name:")
        const lastName = await ask("Last name:")
        const email = await ask("Email:")
        const password = await ask("Password:", true)
        const { fieldErrors } = validateRegistration({ firstName, lastName, email, password })
        if (Object.keys(fieldErrors).length) {
            console.log(Object.values(fieldErrors).join("\n"))
            continue
        }
        if (password !== await ask("Repeat password:", true)) {
            console.log("Passwords did not match. Enter the account details again.")
            continue
        }
        const result = spawnSync(process.execPath, ["src/database/seedSupervisor.js"], {
            stdio: "inherit",
            env: {
                ...process.env,
                SUPERVISOR_FIRST_NAME: firstName,
                SUPERVISOR_LAST_NAME: lastName,
                SUPERVISOR_EMAIL: email,
                SUPERVISOR_PASSWORD: password
            }
        })
        if (result.status !== 0) throw new Error("Could not create the Supervisor.")
        return
    }
}

try {
    await configure()
    const { default: db } = await import("../src/database/db.js")
    const existing = db.prepare("SELECT 1 FROM user_account WHERE role = 'SUPERVISOR'").get()
    db.close()
    if (existing) console.log("Keeping existing Supervisor accounts.")
    else await createSupervisor()
} catch (error) {
    console.error(error.message)
    process.exitCode = 1
} finally {
    input.close()
}
