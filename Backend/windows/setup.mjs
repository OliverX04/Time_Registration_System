import { randomBytes } from "node:crypto"
import { existsSync, writeFileSync } from "node:fs"
import { ask, yes, input } from "./prompts.mjs"
import { chooseEmail, withEmailSettings } from "./emailSettings.mjs"
import { spawnSync } from "node:child_process"
import { validateRegistration } from "../src/validation/accounts.js"

async function configure() {
    if (existsSync(".env")) {
        console.log("Keeping the existing Backend/.env settings.")
        return
    }
    console.log("Use test accounts on a trusted network. The demo uses HTTP.")
    const share = await yes("Allow other devices on the local network to connect?")
    const mail = await chooseEmail()
    const settings = [
        "JWT_SECRET=" + randomBytes(32).toString("hex"),
        "HOST=" + (share ? "0.0.0.0" : "127.0.0.1"),
        "PORT=3100"
    ].join("\n")
    writeFileSync(".env", withEmailSettings(settings, mail), { flag: "wx", mode: 0o600 })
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
