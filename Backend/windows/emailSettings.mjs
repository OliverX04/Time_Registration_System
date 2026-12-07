import { parse } from "dotenv"
import { isDeepStrictEqual } from "node:util"
import { createTransport, mailSettings } from "../src/services/mailTransport.js"
import { ask, yes } from "./prompts.mjs"

const mailKey = /^(MAIL_MODE|SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS|SMTP_FROM)$/

// Replace only email settings. Check that dotenv will read every value back exactly.
export function withEmailSettings(original, settings) {
    const previous = parse(original)
    for (const key of Object.keys(previous)) {
        if (!mailKey.test(key)) continue
        if (/[\r\n]/.test(previous[key])) throw new Error("Check multiline email settings in Backend/.env.")
        delete previous[key]
    }
    const lines = original.split(/\r?\n/).filter(line => {
        const key = line.match(/^\s*(?:export\s+)?(\w+)\s*[=:]/)?.[1]
        return !mailKey.test(key)
    })
    while (lines.at(-1) === "") lines.pop()
    for (const [key, value] of Object.entries(settings)) {
        const quote = value.includes("'") ? '"' : "'"
        lines.push(key + "=" + (unquoted(value) ? value : quote + value + quote))
    }
    const result = [...lines, ""].join(original.includes("\r\n") ? "\r\n" : "\n")
    if (!isDeepStrictEqual(parse(result), { ...previous, ...settings })) {
        throw new Error("These settings cannot be saved safely. Check the format of Backend/.env.")
    }
    return result
}

function unquoted(value) {
    return /^[a-zA-Z0-9@._+-]+$/.test(value)
}

async function address(label) {
    const email = (await ask(label)).trim()
    if (!/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)) throw new Error("Enter a valid email address.")
    return email
}

export async function chooseEmail() {
    console.log("\n1. Disable email\n2. Mailpit (local testing)\n3. Gmail\n4. Custom SMTP")
    const choice = (await ask("Choose an option [1]:")).trim() || "1"
    if (choice === "1") return { MAIL_MODE: "off" }
    if (choice === "2") {
        console.log("Run Start Mailpit.cmd separately before testing email.")
        return { MAIL_MODE: "mailpit" }
    }
    if (!["3", "4"].includes(choice)) throw new Error("Choose a number from 1 to 4.")

    const gmail = choice === "3"
    const host = gmail ? "smtp.gmail.com" : (await ask("SMTP server:")).trim()
    const port = gmail ? "587" : (await ask("SMTP port [587]:")).trim() || "587"
    const user = gmail ? await address("Gmail address:") : (await ask("SMTP username:")).trim()
    const from = gmail ? user : await address("Sender email address:")
    if (!host || /\s/.test(host) || !user || !/^\d+$/.test(port) || +port < 1 || +port > 65535) {
        throw new Error("Check the SMTP server, port and username.")
    }
    if (gmail) console.log("Generate an App Password at https://myaccount.google.com/apppasswords. Keep your normal Gmail password private.")
    let pass = await ask(gmail ? "Google App Password (hidden):" : "SMTP password (hidden):", true)
    if (gmail) pass = pass.replace(/\s/g, "")
    if (!pass || (gmail && !/^[a-zA-Z0-9]{16}$/.test(pass))) {
        throw new Error(gmail ? "Enter the 16-character Google App Password." : "Enter the SMTP password.")
    }

    const settings = { MAIL_MODE: "smtp", SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_FROM: from, SMTP_PASS: pass }
    const transport = createTransport(mailSettings(settings).options)
    console.log("Checking the encrypted connection and login. No email will be sent.")
    try {
        await transport.verify()
    } catch (error) {
        if (error.code === "EAUTH") throw new Error("Login rejected. Check your username and app password.")
        throw new Error("Could not verify SMTP. Check your connection, server, port and TLS settings.")
    } finally {
        transport.close()
    }
    console.log("Login accepted. Your SMTP password will be saved locally in Backend/.env. Keep this folder private.")
    console.log("An enabled schedule can email all Supervisors immediately on startup. Disable it first for private testing.")
    if (!await yes("Save real email settings?")) throw new Error("Cancelled.")
    return settings
}
