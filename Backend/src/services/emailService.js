import { accountOrigins, openingInstructions, selectOrigin } from "./accountLinks.js"
import { createTransport, mailSettings } from "./mailTransport.js"

export function validRecipient(to) {
    return typeof to === "string" && to.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)
}

export async function sendEmail(to, subject, text, attachments = []) {
    const { options, from } = mailSettings()
    if (!options) throw new Error("Email is not configured.")
    if (!validRecipient(to)) throw new Error("Invalid recipient.")
    const transport = createTransport(options)
    await transport.sendMail({
        from: { name: "Time Registration", address: from },
        to: { name: "", address: to },
        subject, text, attachments
    })
}

export function sendInvitation(email, origin, token) {
    return sendEmail(email, "Invitation to the Time Registration System", [
        "You have been invited to create a Supervisor account.",
        "",
        openingInstructions(origin),
        "Choose your password using this private link:",
        origin + "/accept-invitation#" + token,
        "",
        "The link works once and expires in 24 hours. Keep it private.",
        "If you did not expect this invitation, ignore this email."
    ].join("\n"))
}

export async function notifyActivation(email, server) {
    const { mode, options } = mailSettings()
    if (mode === "off") return "Email is off. Let the Intern know they can sign in."
    if (!options) return "Check email settings and tell the Intern they can sign in."

    try {
        const origin = selectOrigin(await accountOrigins(server))
        const login = origin
            ? openingInstructions(origin) + "\n" + origin + "/login"
            : "Use the address your Supervisor shared with you."
        await sendEmail(email, "Your internship is active", [
            "Your Supervisor has activated your internship.",
            "You can now sign in to Time Registration with the email and password you registered with.",
            "",
            login,
            "",
            "If you did not register, contact your Supervisor."
        ].join("\n"))
        return mode === "mailpit" ? "The activation email is in Mailpit only." : "Activation email sent."
    } catch {
        return "Email delivery could not be confirmed. Let the Intern know they can sign in."
    }
}
