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

export function inviteSupervisor(firstName, lastName, email, sendEmail, origin) {
    return postInvitation("", { firstName, lastName, email, sendEmail, origin }, { Authorization: `Bearer ${getToken()}` })
}

export function acceptSupervisorInvitation(token, password) {
    return postInvitation("/accept", { token, password })
}

export function checkSupervisorInvitation(token) {
    return postInvitation("/check", { token })
}

async function getOptions(path) {
    const response = await fetch(`${API_URL}/supervisors/${path}`, {
        headers: { Authorization: `Bearer ${getToken()}` }
    })
    if (!response.ok) throw new Error("Could not load sharing options.")
    return response.json()
}

export function getNetworkLinks() {
    return getOptions("network-links")
}

export function getInvitationOptions() {
    return getOptions("invitation-options")
}
