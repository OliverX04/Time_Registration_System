import { API_URL } from "./apiConfig.js"
import { getToken } from "./authService.js"

async function request(path, options = {}) {
    const response = await fetch(`${API_URL}/attendance-reports${path}`, {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${getToken()}` }
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "Could not load attendance reports.")
    return data
}

export function loadReportSettings(signal) {
    return request("", { signal })
}

export function saveReportSettings(settings) {
    return request("", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings)
    })
}

export function previewReport(date, signal) {
    return request(`/preview?date=${encodeURIComponent(date)}`, { signal })
}

export function sendTestEmail() {
    return request("/test", { method: "POST" })
}
