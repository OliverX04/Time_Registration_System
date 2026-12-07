import { readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs"
import { chooseEmail, withEmailSettings } from "./emailSettings.mjs"
import { input } from "./prompts.mjs"

try {
    const original = readFileSync(".env", "utf8")
    const updated = withEmailSettings(original, await chooseEmail())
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
    console.log("Email settings saved.")
} catch (error) {
    console.error(error.message)
    console.error("Email settings were not changed.")
    process.exitCode = 1
} finally {
    input.close()
}
