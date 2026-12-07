import { parse } from "dotenv"
import { isDeepStrictEqual } from "node:util"
import { readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs"

const mailKey = /^(MAIL_MODE|SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS|SMTP_FROM)$/

// Replace only the selected group of settings. Check that dotenv will read every value back exactly.
export function withSettings(original, settings) {
    const keys = settings.HOST ? /^HOST$/ : mailKey
    const previous = parse(original)
    for (const key of Object.keys(previous)) {
        if (!keys.test(key)) continue
        if (/[\r\n]/.test(previous[key])) throw new Error("Check multiline settings in Backend/.env.")
        delete previous[key]
    }
    const lines = original.split(/\r?\n/).filter(line => {
        const key = line.match(/^\s*(?:export\s+)?(\w+)\s*[=:]/)?.[1]
        return !keys.test(key)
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

export function saveSettings(original, updated) {
    if (readFileSync(".env", "utf8") !== original) throw new Error("Settings changed during setup. Try again.")

    // Replace the file only after the new configuration has been written successfully.
    const temporary = ".env." + process.pid + ".tmp"
    writeFileSync(temporary, updated, { flag: "wx", mode: 0o600 })
    try {
        renameSync(temporary, ".env")
    } catch (error) {
        unlinkSync(temporary)
        throw error
    }
}
