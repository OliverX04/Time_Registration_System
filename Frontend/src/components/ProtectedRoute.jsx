
import { useEffect, useState } from "react"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { Navigate } from "react-router-dom"
import {
    getToken,
    getCurrentUser,
    checkAccountStatus,
    logoutUser
} from "../services/authService.js"

function ProtectedRoute({ children, requiredRole }) {
    const token = getToken()
    const user = getCurrentUser()
    const userId = user?.id

    const [status, setStatus] = useState("checking")

    const [revision, setRevision] = useState(0)
    useAutoRefresh(() => setRevision(value => value + 1))

    useEffect(() => {
        function onLoginChange(event) {
            if ((event.key === "jwt" || event.key === null) && getToken() !== token) {
                window.location.reload()
            }
        }
        window.addEventListener("storage", onLoginChange)
        return () => window.removeEventListener("storage", onLoginChange)
    }, [token])

    useEffect(() => {
        let cancelled = false

        async function verifyAccount() {
            if (!token || !userId) {
                setStatus("loggedOut")
                return
            }

            try {
                const isEnabled = await checkAccountStatus()

                if (cancelled || getToken() !== token) return

                if (!isEnabled) {
                    logoutUser()
                    setStatus("loggedOut")
                } else {
                    setStatus("allowed")
                }
            } catch {
                if (!cancelled) {
                    setStatus(previous => previous === "allowed" ? previous : "error")
                }
            }
        }

        verifyAccount()

        return () => {
            cancelled = true
        }
    }, [token, userId, revision])

    if (!token || !userId || status === "loggedOut") {
        return <Navigate to="/login" replace state={{ sessionEnded: status === "loggedOut" }} />
    }

    if (requiredRole && user.role !== requiredRole) {
        return <Navigate to="/login" replace />
    }

    if (status === "checking") {
        return <p>Checking account access...</p>
    }

    if (status === "error") {
        return (
            <div>
                <p>Unable to verify your account.</p>
                <button onClick={() => window.location.reload()}>
                    Try Again
                </button>
            </div>
        )
    }

    return children
}

export default ProtectedRoute
