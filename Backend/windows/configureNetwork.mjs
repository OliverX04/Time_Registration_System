import { readFileSync } from "node:fs"
import { chooseHost, input } from "./prompts.mjs"
import { saveSettings, withSettings } from "./settingsFile.mjs"

try {
    const original = readFileSync(".env", "utf8")
    const host = await chooseHost()
    saveSettings(original, withSettings(original, { HOST: host }))
    console.log(host === "127.0.0.1" ? "Access limited to this PC." : "Network access enabled.")
} catch (error) {
    console.error(error.message)
    console.error("Network settings were not changed.")
    process.exitCode = 1
} finally {
    input.close()
}
