import { useEffect, useState } from "react"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import { attendanceQueueChanged, getAttendanceDecisionSummaries } from "../services/attendanceService.js"
import { attendanceDecisionsSeen, unseenAttendanceDecisions } from "../services/attendanceDecisions.js"
import { getSupervisorSummary } from "../services/internshipService.js"
import {
    getCurrentUser,
    logoutUser
} from "../services/authService.js"
import "../styles/sidebar.css"

function AppLayout({ children }) {
    const navigate = useNavigate()
    const user = getCurrentUser()
    const internId = user?.role === "INTERN" ? user.id : null
    const { pathname } = useLocation()
    const [decisionCount, setDecisionCount] = useState(0)
    const isSupervisor = user?.role === "SUPERVISOR"
    const supervisorId = isSupervisor ? user.id : null
    const [summary, setSummary] = useState({ counts: null, error: "" })
    const [summaryVersion, setSummaryVersion] = useState(0)
    const pendingCount = summary.counts?.pendingCorrections
    const homePath = isSupervisor
        ? "/supervisor-dashboard"
        : "/intern-dashboard"

    useEffect(() => {
        if (!internId) return
        let active = true
        let requests = []
        let latestLoad = 0

        function updateCount() {
            setDecisionCount(unseenAttendanceDecisions(requests, internId).length)
        }

        async function loadDecisions() {
            const load = ++latestLoad
            try {
                const result = await getAttendanceDecisionSummaries()
                if (!active || load !== latestLoad) return
                requests = result.requests
                updateCount()
            } catch {
                // Attendance History handles errors when the user opens it.
            }
        }

        loadDecisions()
        window.addEventListener("focus", loadDecisions)
        window.addEventListener(attendanceDecisionsSeen, updateCount)
        window.addEventListener("storage", updateCount)
        return () => {
            active = false
            window.removeEventListener("focus", loadDecisions)
            window.removeEventListener(attendanceDecisionsSeen, updateCount)
            window.removeEventListener("storage", updateCount)
        }
    }, [internId, pathname])

    useEffect(() => {
        if (!supervisorId) return
        let active = true
        let latestLoad = 0

        async function loadSummary() {
            const load = ++latestLoad
            setSummary({ counts: null, error: "" })
            try {
                const counts = await getSupervisorSummary()
                if (active && load === latestLoad) setSummary({ counts, error: "" })
            } catch {
                if (active && load === latestLoad) setSummary({ counts: null, error: "Could not load the dashboard counts." })
            }
        }

        loadSummary()
        window.addEventListener("focus", loadSummary)
        window.addEventListener(attendanceQueueChanged, loadSummary)
        return () => {
            active = false
            window.removeEventListener("focus", loadSummary)
            window.removeEventListener(attendanceQueueChanged, loadSummary)
        }
    }, [supervisorId, pathname, summaryVersion])

    function handleLogout() {
        logoutUser()
        navigate("/login")
    }

    return (
        <div className="app-layout">
            <a className="skip-link" href="#main-content">Skip to content</a>
            <aside className="sidebar">
                <nav className="sidebar-navigation" aria-label="Main navigation">
                    <NavLink className="sidebar-link" to={homePath} end>
                        Home
                    </NavLink>

                    {!isSupervisor && (
                        <>
                            <NavLink className="sidebar-link sidebar-link-with-badge" to={`${homePath}/attendance-history`}>
                                Attendance History
                                {decisionCount > 0 && (
                                    <span className="sidebar-notification-badge"
                                        aria-label={`${decisionCount} unread correction notifications`}>
                                        {decisionCount > 99 ? "99+" : decisionCount}
                                    </span>
                                )}
                            </NavLink>

                        </>
                    )}

                    {isSupervisor && (
                        <NavLink className="sidebar-link" to={`${homePath}/projects`}>
                            Projects
                        </NavLink>
                    )}

                    {isSupervisor && (
                        <NavLink className="sidebar-link" to={`${homePath}/interns`}>
                            Interns
                        </NavLink>
                    )}

                    {isSupervisor && (
                        <NavLink className="sidebar-link sidebar-link-with-badge" to={`${homePath}/attendance`}>
                            Attendance
                            {pendingCount > 0 && (
                                <span className="sidebar-notification-badge" aria-label={`${pendingCount} pending correction requests`}>
                                    {pendingCount > 99 ? "99+" : pendingCount}
                                </span>
                            )}
                        </NavLink>
                    )}

                    {isSupervisor && (
                        <NavLink className="sidebar-link" to={`${homePath}/attendance-reports`}>
                            Attendance reports
                        </NavLink>
                    )}

                    <NavLink className="sidebar-link" to={`${homePath}/statistics`}>
                        Statistics
                    </NavLink>

                    <NavLink className="sidebar-link" to={`${homePath}/tasks`}>
                        Tasks
                    </NavLink>

                    {isSupervisor && (
                        <NavLink
                            className="sidebar-link"
                            to={`${homePath}/register-supervisor`}
                        >
                            Invite Supervisor
                        </NavLink>
                    )}

                    <NavLink className="sidebar-link" to="/change-password">
                        Change password
                    </NavLink>

                    {isSupervisor && (
                        <NavLink className="sidebar-link" to={`${homePath}/backups`}>
                            Database backups
                        </NavLink>
                    )}

                    <button
                        className="sidebar-link sidebar-logout"
                        type="button"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>
                </nav>
            </aside>

            <main className="app-content" id="main-content" tabIndex={-1}>
                {typeof children === "function"
                    ? children(summary, () => setSummaryVersion((version) => version + 1))
                    : children}
            </main>
        </div>
    )
}

export default AppLayout
