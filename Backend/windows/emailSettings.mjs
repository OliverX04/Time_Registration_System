import { createTransport, mailSettings } from "../src/services/mailTransport.js"
import { ask, yes } from "./prompts.mjs"

async function address(label) {
    const email = (await ask(label)).trim()
    if (!/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)) throw new Error("Enter a valid email address.")
    return email
}

export async function chooseEmail() {
    console.log("\n1. Skip email setup for now\n2. Mailpit (local testing)\n3. Gmail (send real email)\n4. Custom SMTP")
    const choice = (await ask("Choose an option [1]:")).trim() || "1"
    if (choice === "1") {
        console.log("Share Supervisor invitations manually. Tell Interns when you activate them.")
        console.log("Password recovery and scheduled emails need email. Report previews still work.")
        console.log("To enable email later, run Configure email.cmd and restart the app.")
        return { MAIL_MODE: "off" }
    }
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
    console.log("The server checks attendance reports and weekly backup email on startup. Disable both schedules for private testing.")
    if (!await yes("Save real email settings?")) throw new Error("Cancelled.")
    return settings
}
