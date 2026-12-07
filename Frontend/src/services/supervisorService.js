import { API_URL } from "./apiConfig.js"
import { getToken } from "./authService.js"

async function postInvitation(path, body, headers = {}) {
    const response = await fetch(`${API_URL}/supervisors/invitations${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body)
    })
    const data = await response.json()
    if (!response.ok) {
        const error = new Error(data.error || "Could not complete the invitation.")
        error.status = response.status
        error.fieldErrors = data.fieldErrors ?? {}
        throw error
    }
    return data
}

export function inviteSupervisor(firstName, lastName, email) {
    return postInvitation("", { firstName, lastName, email }, { Authorization: `Bearer ${getToken()}` })
}

export function acceptSupervisorInvitation(token, password) {
    return postInvitation("/accept", { token, password })
}

export function checkSupervisorInvitation(token) {
    return postInvitation("/check", { token })
}

export async function getNetworkLinks() {
    const response = await fetch(`${API_URL}/supervisors/network-links`, {
        headers: { Authorization: `Bearer ${getToken()}` }
    })
    if (!response.ok) throw new Error("Could not load network addresses.")
    return response.json()
}
