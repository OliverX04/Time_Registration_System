import { useEffect, useRef, useState } from "react"
import { getNetworkLinks } from "../services/supervisorService.js"

const onHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
const localLink = { name: "This PC only", url: new URL("/login", window.location.origin).href }

export default function ShareLink({ token, origin }) {
    const [network, setNetwork] = useState(null)
    const [preferred, setPreferred] = useState(() => sessionStorage.getItem("loginAddress"))
    const [message, setMessage] = useState("")
    const input = useRef(null)

    useEffect(() => {
        if (!onHost || origin) return
        let active = true
        getNetworkLinks()
            .then(result => { if (active) setNetwork(result) })
            .catch(() => { if (active) setNetwork({ links: [], error: true }) })
        return () => { active = false }
    }, [origin])

    if (!origin && onHost && !network) return <p role="status">Checking network addresses…</p>

    let hint = "Share this sign-in link with Interns on the same network."
    if (origin) hint = ""
    else if (!onHost) hint = "This link uses your current address. Check that Interns can reach it from their devices."
    else if (network.localOnly) hint = "Only this PC can open the app. To share it, stop the server, run Configure network.cmd and restart the app."
    else if (network.error) hint = "Could not check network addresses. Reload this page to try again."
    else if (!network.links.length) hint = "No network address found. Connect this PC to Wi-Fi or Ethernet and reload this page."

    const choices = origin ? [{ url: origin }] : onHost ? network.links : [localLink]
    if (!token && !choices.length) return <p>{hint}</p>

    // Keep invitation tokens in the link only. Remember just the selected sign-in address.
    const options = token && onHost && !origin ? [...choices, localLink] : choices
    const selected = options.find(link => link.url === preferred) ?? options[0]
    const url = new URL(token ? "/accept-invitation" : "/login", selected.url)
    if (token) url.hash = token

    function selectAddress(event) {
        setPreferred(event.target.value)
        sessionStorage.setItem("loginAddress", event.target.value)
        setMessage("")
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(url.href)
            setMessage("Link copied.")
        } catch {
            input.current?.focus()
            input.current?.select()
            setMessage("Link selected. Use your browser’s Copy command or press Ctrl+C.")
        }
    }

    return (
        <div className="form-group share-link">
            {!token && <p>{hint}</p>}
            {token && onHost && !choices.length && <p>{hint}</p>}
            {options.length > 1 && <>
                <label htmlFor="share-network">Network address</label>
                <select id="share-network" value={selected.url} onChange={selectAddress}>
                    {options.map(link => (
                        <option key={link.url} value={link.url}>{link.name} ({new URL(link.url).host})</option>
                    ))}
                </select>
            </>}
            {token && !origin && !network?.localOnly && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && <p>This invitation opens only on this PC.</p>}
            <label htmlFor={token ? "invitation-link" : "login-link"}>{token ? "Private setup link" : "Sign-in link"}</label>
            <div className="share-link-row">
                <input id={token ? "invitation-link" : "login-link"} ref={input} type="text" readOnly value={url.href}
                    onFocus={event => event.target.select()} />
                <button type="button" className="auth-button" onClick={copy}>Copy link</button>
            </div>
            {message && <p role="status">{message}</p>}
        </div>
    )
}
