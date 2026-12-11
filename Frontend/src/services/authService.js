import { API_URL } from "./apiConfig.js"

export async function registerUser(firstName, lastName, email, password) {
    const response = await fetch(`${API_URL}/signup`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            firstName,
            lastName,
            email,
            password
        })
    })

    const data = await response.json()

    if (!response.ok) {
        const error = new Error(data.error || "Registration failed")
        error.fieldErrors = data.fieldErrors || {}
        throw error
    }

    return data
}

export async function loginUser(email, password) {
    const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            email,
            password
        })
    })

    const data = await response.json()

    if (!response.ok) {
        throw new Error(response.status === 401
            ? "Unable to sign in. Check your email and password. New Intern accounts need Supervisor activation."
            : data.error || "Unable to sign in.")
    }

    const authHeader = response.headers.get("Authorization")

    if (!authHeader) {
        throw new Error("Authentication token missing")
    }

    const token = authHeader.split(" ")[1]

    localStorage.setItem("jwt", token)
    localStorage.setItem("user", JSON.stringify(data.user))

    return data.user
}

export function getToken() {
    return localStorage.getItem("jwt")
}

export async function changePassword(currentPassword, newPassword, token) {
    const response = await fetch(`${API_URL}/account/password`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ currentPassword, newPassword })
    })
    const data = await response.json()
    if (!response.ok) {
        throw new Error(data.error || "Unable to change password.")
    }
}

export function getCurrentUser() {
    const user = localStorage.getItem("user")

    if (!user) {
        return null
    }

    return JSON.parse(user)
}

export function logoutUser() {
    localStorage.removeItem("jwt")
    localStorage.removeItem("user")
}

export async function checkAccountStatus() {
    const response = await fetch(
        `${API_URL}/internships/me/status`,
        {
            headers: {
                Authorization: `Bearer ${getToken()}`
            }
        }
    )

    if (response.status === 401 || response.status === 403) {
        return false
    }

    if (!response.ok) {
        throw new Error("Unable to verify account status.")
    }

    const data = await response.json()

    return data.isEnabled
}

async function postRecovery(path, body) {
    const response = await fetch(`${API_URL}/account/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    })
    const data = await response.json()
    if (!response.ok) {
        const error = new Error(data.error || "Could not complete password recovery.")
        error.status = response.status
        throw error
    }
    return data
}

export function requestPasswordReset(email) {
    return postRecovery("forgot-password", { email, origin: window.location.origin })
}

export function checkPasswordReset(token) {
    return postRecovery("reset-password/check", { token })
}

export function resetPassword(token, newPassword) {
    return postRecovery("reset-password", { token, newPassword })
}
