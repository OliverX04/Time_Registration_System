import { createInterface } from "node:readline"
import { Writable } from "node:stream"

// Keep password input out of the console and command history.
let hidden = false
const output = new Writable({
    write(chunk, encoding, done) {
        if (!hidden) process.stdout.write(chunk)
        done()
    }
})
export const input = createInterface({
    input: process.stdin, output, terminal: Boolean(process.stdin.isTTY), historySize: 0
})
input.on("SIGINT", () => input.close())
const lines = input[Symbol.asyncIterator]()

export async function ask(label, password = false) {
    process.stdout.write(label + " ")
    hidden = password
    const line = await lines.next()
    hidden = false
    if (password) console.log()
    if (line.done) throw new Error("Setup cancelled.")
    return line.value
}

export async function yes(label) {
    while (true) {
        const answer = (await ask(label + " [y/N]")).trim().toLowerCase()
        if (["y", "yes"].includes(answer)) return true
        if (["", "n", "no"].includes(answer)) return false
        console.log("Enter y or n.")
    }
}

export async function chooseHost() {
    console.log("\nN  Only this PC can open the app. Email can still be sent.")
    console.log("   Open invitation and password reset links on this PC.")
    console.log("Y  Other devices can connect on reachable networks. Use a trusted network and test accounts over HTTP.")
    console.log("   Sign in on this PC and copy the login link from Supervisor home.")
    return await yes("Allow network access?") ? "0.0.0.0" : "127.0.0.1"
}
