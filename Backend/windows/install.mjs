import { spawn } from "node:child_process"
import { appendFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

// Only capture the build. Account and email prompts run separately.
const log = resolve("../setup.log")
console.log("Installation output:", log)
writeFileSync(log, `Started ${new Date().toISOString()} with Node ${process.version}\n`)

async function run(directory, command) {
    const heading = `\n[${directory}] ${command}\n`
    process.stdout.write(heading)
    appendFileSync(log, heading)
    const child = spawn("cmd.exe", ["/d", "/c", command], {
        cwd: resolve("..", directory),
        stdio: ["ignore", "pipe", "pipe"]
    })
    function copy(chunk) {
        process.stdout.write(chunk)
        appendFileSync(log, chunk)
    }
    child.stdout.on("data", copy)
    child.stderr.on("data", copy)
    const code = await new Promise((resolve, reject) => {
        child.on("error", reject)
        child.on("close", resolve)
    })
    if (code !== 0) throw new Error(`${command} stopped (exit code ${code}).`)
}

try {
    await run("Backend", "npm.cmd ci --ignore-scripts")
    await run("Frontend", "npm.cmd ci")
    await run("Frontend", "npm.cmd run build")
    appendFileSync(log, "\nInstallation and build completed.\n")
} catch (error) {
    appendFileSync(log, `\n${error.message}\n`)
    console.error(error.message, "See", log)
    process.exitCode = 1
}
