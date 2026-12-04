import { networkInterfaces } from "node:os"
import { spawn } from "node:child_process"
import { server } from "../src/index.js"

server.on("error", error => {
    console.error(error.code === "EADDRINUSE"
        ? "This port is already in use. Close the other server or change PORT in Backend/.env."
        : error.message)
    process.exitCode = 1
})

server.once("listening", () => {
    const { address, port } = server.address()
    const local = address === "0.0.0.0" ? "127.0.0.1" : address
    const url = `http://${local}:${port}/login`
    console.log("Open on this PC:", url)
    if (address === "0.0.0.0") {
        console.log("For other devices, choose the address of your shared Wi-Fi or Ethernet network:")
        for (const [name, addresses] of Object.entries(networkInterfaces())) {
            for (const ip of addresses) {
                if (ip.family === "IPv4" && !ip.internal) {
                    console.log(`  ${name}: http://${ip.address}:${port}/login`)
                }
            }
        }
    }
    console.log("Keep this window open. Press Ctrl+C to stop the application.")
    spawn("explorer.exe", [url], { stdio: "ignore" })
        .on("error", () => console.log("Open the address above in your browser."))
})
