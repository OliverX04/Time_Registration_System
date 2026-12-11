import { getNetworkLinks } from "./networkLinks.js"

// Never construct account links from an unchecked Host header or browser-supplied URL.
export function configuredOrigin(value = process.env.APP_BASE_URL) {
    if (!value) return null
    try {
        const url = new URL(value)
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
            url.pathname !== "/" || url.search || url.hash) return null
        return url.origin
    } catch {
        return null
    }
}

export async function accountOrigins(server) {
    if (process.env.APP_BASE_URL) {
        const url = configuredOrigin()
        return url ? [{ name: "Configured application address", url }] : []
    }
    const { address, port } = server.address()
    if (address === "127.0.0.1" || address === "::1") {
        const host = address === "::1" ? "[::1]" : address
        return [{ name: "This PC only", url: "http://" + host + ":" + port }]
    }
    const links = await getNetworkLinks(address, port)
    return links.map(link => ({ name: link.name, url: new URL(link.url).origin }))
}

export function isLocalOrigin(origin) {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)
}

export function openingInstructions(origin) {
    return isLocalOrigin(origin)
        ? "Open this link only on the PC running Time Registration. It will not work on another device."
        : "If the app runs on the school network, connect to that network first."
}

export function selectOrigin(origins, requested) {
    if (requested) return origins.find(item => item.url === requested)?.url ?? null
    return origins.length === 1 ? origins[0].url : null
}

const loopbackHosts = {
    "127.0.0.1": "127.0.0.1",
    "::ffff:127.0.0.1": "127.0.0.1",
    "::1": "[::1]"
}

export async function recoveryOrigin(socket, requested) {
    // The launcher opens loopback even when the server also listens on the LAN.
    // Only use it for a request made over loopback on this server's actual port.
    if (!process.env.APP_BASE_URL && loopbackHosts[socket.localAddress] && loopbackHosts[socket.remoteAddress]) {
        const url = new URL(`http://${loopbackHosts[socket.localAddress]}:${socket.localPort}`).origin
        if (requested === url) return url
    }

    const origins = await accountOrigins(socket.server)
    return selectOrigin(origins, requested) ?? selectOrigin(origins)
}
