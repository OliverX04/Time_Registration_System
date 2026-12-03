import { useEffect, useEffectEvent } from "react"

export default function useAutoRefresh(refresh, enabled = true) {
    const refreshVisiblePage = useEffectEvent(() => {
        if (document.visibilityState === "visible") refresh()
    })

    useEffect(() => {
        if (!enabled) return

        // Switching tabs can fire both events. Refresh once when the page returns.
        let pending
        function onReturn() {
            clearTimeout(pending)
            pending = setTimeout(refreshVisiblePage, 50)
        }

        const timer = setInterval(refreshVisiblePage, 30000)
        window.addEventListener("focus", onReturn)
        document.addEventListener("visibilitychange", onReturn)
        return () => {
            clearTimeout(pending)
            clearInterval(timer)
            window.removeEventListener("focus", onReturn)
            document.removeEventListener("visibilitychange", onReturn)
        }
    }, [enabled])
}
