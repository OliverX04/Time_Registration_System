import nodemailer from "nodemailer"

export function mailSettings(env = process.env) {
    const { MAIL_MODE, SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM } = env
    if (MAIL_MODE === "mailpit") {
        return {
            mode: "mailpit",
            from: "attendance@example.test",
            options: { host: "127.0.0.1", port: 1025, ignoreTLS: true }
        }
    }
    if (MAIL_MODE !== "smtp") return { mode: "off" }

    const port = Number(env.SMTP_PORT || 587)
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM || !Number.isInteger(port) || port < 1 || port > 65535) {
        return { mode: "smtp" }
    }
    return {
        mode: "smtp",
        from: SMTP_FROM,
        options: {
            host: SMTP_HOST, port, secure: port === 465, requireTLS: true,
            auth: { user: SMTP_USER, pass: SMTP_PASS }
        }
    }
}

export function createTransport(options) {
    return nodemailer.createTransport({
        ...options, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000
    })
}

// Other errors may occur after the server has already accepted the message.
export function deliveryDefinitelyFailed(error) {
    return error.responseCode >= 400 || error.command === "CONN" ||
        ["EAUTH", "EDNS", "EENVELOPE", "ECONNECTION"].includes(error.code)
}
