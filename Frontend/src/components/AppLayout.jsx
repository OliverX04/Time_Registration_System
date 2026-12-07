import { confirmDiscard } from "../hooks/useUnsavedChanges.js"
import { useEffect, useRef, useState } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { getAttendanceDecisionSummaries } from "../services/attendanceService.js"
import { attendanceDecisionsSeen, unseenAttendanceDecisions } from "../services/attendanceDecisions.js"
import { getSupervisorSummary, supervisorCountsChanged } from "../services/internshipService.js"
import {
    getCurrentUser,
    logoutUser
} from "../services/authService.js"
import "../styles/sidebar.css"

function Badge({ count, label }) {
    if (!count) return null
    return (
        <span className="sidebar-notification-badge" role="img" aria-label={label} title={label}>
            {count > 99 ? "99+" : count}
        </span>
    )
}

function AppLayout({ children, readsDecisions = false }) {
    const [menuOpen, setMenuOpen] = useState(false)
    const navigate = useNavigate()
    const user = getCurrentUser()
    const internId = user?.role === "INTERN" && !readsDecisions ? user.id : null
    const { pathname } = useLocation()
    const [decisionCount, setDecisionCount] = useState(0)
    const isSupervisor = user?.role === "SUPERVISOR"
    const supervisorId = isSupervisor ? user.id : null
    const [summary, setSummary] = useState({ counts: null, error: "" })
    const [summaryVersion, setSummaryVersion] = useState(0)
    useAutoRefresh(() => setSummaryVersion((version) => version + 1), !readsDecisions)
    const pendingCount = summary.counts?.pendingCorrections ?? 0
    const awaitingCount = summary.counts?.awaitingActivation ?? 0
    const awaitingLabel = awaitingCount === 1 ? "1 Intern awaiting activation" : `${awaitingCount} Interns awaiting activation`
    const pendingLabel = pendingCount === 1 ? "1 pending correction request" : `${pendingCount} pending correction requests`
    const decisionLabel = decisionCount === 1 ? "1 unread correction decision" : `${decisionCount} unread correction decisions`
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
        window.addEventListener(supervisorCountsChanged, loadSummary)
        return () => {
            active = false
            window.removeEventListener(supervisorCountsChanged, loadSummary)
        }
    }, [supervisorId, pathname, summaryVersion])

    const menuButton = useRef(null)
    useEffect(() => {
        const heading = document.querySelector("#main-content h1")
        if (heading && document.activeElement === document.body) {
            heading.tabIndex = -1
            heading.focus({ preventScroll: true })
            window.scrollTo(0, 0)
        }
    }, [pathname])

    function closeOnEscape(event) {
        if (menuOpen && event.key === "Escape") {
            setMenuOpen(false)
            menuButton.current?.focus()
        }
    }

    function handleLogout() {
        if (!confirmDiscard()) return
        logoutUser()
        navigate("/login")
    }

    return (
        <div className="app-layout">
            <a className="skip-link" href="#main-content">Skip to content</a>
            <aside className="sidebar" onKeyDown={closeOnEscape}>
                <div className="sidebar-brand">Time Registration</div>
                <div className="sidebar-header">
                    <div>
                        <strong>{user?.firstName} {user?.lastName}</strong>
                        <small>{isSupervisor ? "Supervisor" : "Intern"}</small>
                    </div>
                    <button type="button" ref={menuButton} className="sidebar-toggle" aria-expanded={menuOpen}
                        aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}>
                        {menuOpen ? "Close menu" : "Menu"}
                        {!menuOpen && <Badge count={isSupervisor ? awaitingCount + pendingCount : decisionCount}
                            label={isSupervisor ? `${awaitingLabel}, ${pendingLabel}` : decisionLabel} />}
                    </button>
                </div>
                <nav id="main-navigation" className={menuOpen ? "sidebar-navigation is-open" : "sidebar-navigation"}
                    aria-label="Main navigation" onClick={() => setMenuOpen(false)}>
                    <NavLink className="sidebar-link" to={homePath} end>
                        Home
                    </NavLink>

                    {isSupervisor && (
                        <>
                            <div className="sidebar-interns">
                                <NavLink className="sidebar-link" to={`${homePath}/interns`}>Interns</NavLink>
                                {awaitingCount > 0 && (
                                    <Link className="sidebar-activation-link" to={`${homePath}/interns?status=awaiting`}
                                        state={{ showAwaiting: true }} aria-label={`View ${awaitingLabel}`}>
                                        <Badge count={awaitingCount} label={awaitingLabel} />
                                    </Link>
                                )}
                            </div>
                            <NavLink className="sidebar-link" to={`${homePath}/projects`}>Projects</NavLink>
                        </>
                    )}
                    <NavLink className="sidebar-link" to={`${homePath}/tasks`}>Tasks</NavLink>

                    {!isSupervisor && (
                        <NavLink className="sidebar-link sidebar-link-with-badge" to={`${homePath}/attendance-history`}>
                            Attendance history
                            <Badge count={decisionCount} label={decisionLabel} />
                        </NavLink>
                    )}

                    {isSupervisor && (
                        <NavLink className="sidebar-link sidebar-link-with-badge" to={`${homePath}/attendance`}>
                            Attendance
                            <Badge count={pendingCount} label={pendingLabel} />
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
