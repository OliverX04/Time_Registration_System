import { readFileSync } from "node:fs"
import { chooseEmail } from "./emailSettings.mjs"
import { saveSettings, withSettings } from "./settingsFile.mjs"
import { input } from "./prompts.mjs"

try {
    const original = readFileSync(".env", "utf8")
    saveSettings(original, withSettings(original, await chooseEmail()))
    console.log("Email settings saved.")
} catch (error) {
    console.error(error.message)
    console.error("Email settings were not changed.")
    process.exitCode = 1
} finally {
    input.close()
}
