import { openingInstructions } from "./accountLinks.js"
import { createTransport, mailSettings } from "./mailTransport.js"

export async function sendEmail(to, subject, text) {
    const { options, from } = mailSettings()
    if (!options) throw new Error("Email is not configured.")
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) throw new Error("Invalid recipient.")
    const transport = createTransport(options)
    await transport.sendMail({
        from: { name: "Time Registration", address: from },
        to: { name: "", address: to },
        subject, text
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
