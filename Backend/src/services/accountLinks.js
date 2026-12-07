import { getNetworkLinks } from "./networkLinks.js"
import { mailSettings } from "./mailTransport.js"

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
    const links = await getNetworkLinks(address, port)
    if (links.length) return links.map(link => ({ name: link.name, url: new URL(link.url).origin }))
    if (mailSettings().mode === "mailpit") {
        return [{ name: "Test on this PC", url: "http://127.0.0.1:" + port }]
    }
    return []
}

export function selectOrigin(origins, requested) {
    if (requested) return origins.find(item => item.url === requested)?.url ?? null
    return origins.length === 1 ? origins[0].url : null
}
