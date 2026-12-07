import { useEffect, useState } from "react"
import { API_URL } from "../services/apiConfig.js"

export default function useRecoveryStatus() {
    const [status, setStatus] = useState(null)
    useEffect(() => {
        const controller = new AbortController()
        fetch(API_URL + "/account/recovery-status", { signal: controller.signal })
            .then(response => {
                if (!response.ok) throw new Error()
                return response.json()
            })
            .then(setStatus)
            .catch(() => {
                if (!controller.signal.aborted) setStatus({ unknown: true })
            })
        return () => controller.abort()
    }, [])
    return status
}
