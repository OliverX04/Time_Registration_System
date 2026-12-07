import { useEffect, useState } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { attendanceQueueChanged, getAttendanceDecisionSummaries } from "../services/attendanceService.js"
import { attendanceDecisionsSeen, unseenAttendanceDecisions } from "../services/attendanceDecisions.js"
import { getSupervisorSummary, internshipActivationChanged } from "../services/internshipService.js"
import {
    getCurrentUser,
    logoutUser
} from "../services/authService.js"
import "../styles/sidebar.css"

function AppLayout({ children }) {
    const [menuOpen, setMenuOpen] = useState(false)
    const navigate = useNavigate()
    const user = getCurrentUser()
    const internId = user?.role === "INTERN" ? user.id : null
    const { pathname } = useLocation()
    const [decisionCount, setDecisionCount] = useState(0)
    const isSupervisor = user?.role === "SUPERVISOR"
    const supervisorId = isSupervisor ? user.id : null
    const [summary, setSummary] = useState({ counts: null, error: "" })
    const [summaryVersion, setSummaryVersion] = useState(0)
    useAutoRefresh(() => setSummaryVersion((version) => version + 1))
    const pendingCount = summary.counts?.pendingCorrections
    const awaitingCount = summary.counts?.awaitingActivation ?? 0
    const menuCount = isSupervisor ? awaitingCount + (pendingCount ?? 0) : decisionCount
    const awaitingLabel = `${awaitingCount} Intern${awaitingCount === 1 ? "" : "s"} awaiting activation`
    const homePath = isSupervisor
        ? "/supervisor-dashboard"
        : "/intern-dashboard"

    useEffect(() => {
        if (!internId) return
        let active = true
        let requests = []

        function updateCount() {
            setDecisionCount(unseenAttendanceDecisions(requests, internId).length)
        }

        async function loadDecisions() {
            try {
                const result = await getAttendanceDecisionSummaries()
                if (!active) return
                requests = result.requests
                updateCount()
            } catch {
                // Attendance History handles errors when the user opens it.
            }
        }

        loadDecisions()
        window.addEventListener(attendanceDecisionsSeen, updateCount)
        window.addEventListener("storage", updateCount)
        return () => {
            active = false
            window.removeEventListener(attendanceDecisionsSeen, updateCount)
            window.removeEventListener("storage", updateCount)
        }
    }, [internId, pathname, summaryVersion])

    useEffect(() => {
        if (!supervisorId) return
        let active = true
        let latestLoad = 0

        async function loadSummary() {
            const load = ++latestLoad
            try {
                const counts = await getSupervisorSummary()
                if (active && load === latestLoad) setSummary({ counts, error: "" })
            } catch {
                if (active && load === latestLoad) setSummary({ counts: null, error: "Could not load the dashboard counts." })
            }
        }

        loadSummary()
        window.addEventListener(attendanceQueueChanged, loadSummary)
        window.addEventListener(internshipActivationChanged, loadSummary)
        return () => {
            active = false
            window.removeEventListener(attendanceQueueChanged, loadSummary)
            window.removeEventListener(internshipActivationChanged, loadSummary)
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
                <div className="sidebar-header">
                    <div>
                        <strong>{user?.firstName} {user?.lastName}</strong>
                        <small>{isSupervisor ? "Supervisor" : "Intern"}</small>
                    </div>
                    <button type="button" className="sidebar-toggle" aria-expanded={menuOpen}
                        aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}>
                        {menuOpen ? "Close menu" : "Menu"}
                        {!menuOpen && menuCount > 0 && (
                            <span className="sidebar-notification-badge" aria-label={`${menuCount} notifications`}>{menuCount > 99 ? "99+" : menuCount}</span>
                        )}
                    </button>
                </div>
                {isSupervisor && <span className="sidebar-notification-status" role="status">
                    {awaitingCount > 0 ? awaitingLabel : ""}
                </span>}
                <nav id="main-navigation" className={menuOpen ? "sidebar-navigation is-open" : "sidebar-navigation"}
                    aria-label="Main navigation" onClick={() => setMenuOpen(false)}>
                    <NavLink className="sidebar-link" to={homePath} end>
                        Home
                    </NavLink>

                    {isSupervisor && (
                        <>
                            <div className="sidebar-intern-links">
                                <NavLink className="sidebar-link" to={`${homePath}/interns`}>Interns</NavLink>
                                {awaitingCount > 0 && <Link className="sidebar-awaiting-link"
                                    to={`${homePath}/interns?status=awaiting`} aria-label={awaitingLabel} title={awaitingLabel}>
                                    <span className="sidebar-notification-badge" aria-hidden="true">{awaitingCount > 99 ? "99+" : awaitingCount}</span>
                                </Link>}
                            </div>
                            <NavLink className="sidebar-link" to={`${homePath}/projects`}>Projects</NavLink>
                        </>
                    )}
                    <NavLink className="sidebar-link" to={`${homePath}/tasks`}>Tasks</NavLink>

                    {!isSupervisor && (
                        <NavLink className="sidebar-link sidebar-link-with-badge" to={`${homePath}/attendance-history`}>
                            Attendance history
                            {decisionCount > 0 && (
                                <span className="sidebar-notification-badge"
                                    aria-label={`${decisionCount} unread correction notifications`}>
                                    {decisionCount > 99 ? "99+" : decisionCount}
                                </span>
                            )}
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

                    {isSupervisor && (
                        <div className="sidebar-group">
                            <NavLink className="sidebar-link" to={`${homePath}/register-supervisor`}>Invite Supervisor</NavLink>
                            <NavLink className="sidebar-link" to={`${homePath}/backups`}>Database backups</NavLink>
                        </div>
                    )}

                    <div className="sidebar-group">
                        <NavLink className="sidebar-link" to="/change-password">Change password</NavLink>
                        <button className="sidebar-link" type="button" onClick={handleLogout}>Log out</button>
                    </div>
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
