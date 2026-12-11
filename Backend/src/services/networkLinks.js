import { execFile } from "node:child_process"
import { isIPv4 } from "node:net"
import { networkInterfaces } from "node:os"
import { promisify } from "node:util"

async function connectedAdapters() {
    if (process.platform !== "win32") return null

    // Windows can distinguish physical adapters from WSL, VPN and virtual switches.
    const command = [
        "$ErrorActionPreference = 'Stop'",
        "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
        "Get-NetAdapter -Physical | Where-Object Status -eq Up | Select-Object -ExpandProperty Name"
    ].join("; ")
    try {
        const powershell = process.env.SystemRoot + "/System32/WindowsPowerShell/v1.0/powershell.exe"
        const { stdout } = await promisify(execFile)(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], {
            windowsHide: true, timeout: 5000
        })
        return new Set(stdout.trim().split(/\r?\n/))
    } catch {
        // Restricted PCs may block PowerShell. Only suggest familiar LAN adapter names.
        return null
    }
}

function privateIPv4(address) {
    if (!isIPv4(address)) return false
    const [a, b] = address.split(".").map(Number)
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

export function networkCandidates(address, port, interfaces, adapters) {
    const links = []
    for (const [name, entries] of Object.entries(interfaces)) {
        const physical = adapters ? adapters.has(name) : /^(wi-fi|wifi|ethernet|wlan|en\w*\d|eth\d|wlp\d)/i.test(name)
        if (!physical) continue
        for (const ip of entries) {
            if (ip.internal || !privateIPv4(ip.address)) continue
            if (address !== "0.0.0.0" && address !== "::" && address !== ip.address) continue
            links.push({ name, url: `http://${ip.address}:${port}/login` })
        }
    }
    return links
}

export async function getNetworkLinks(address, port) {
    if (address !== "0.0.0.0" && address !== "::" && !privateIPv4(address)) return []
    const adapters = await connectedAdapters()
    return networkCandidates(address, port, networkInterfaces(), adapters)
}
