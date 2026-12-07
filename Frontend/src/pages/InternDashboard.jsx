import { useState, useEffect } from "react"
import { Link } from "react-router-dom"
import useAutoRefresh from "../hooks/useAutoRefresh.js"
import { getProjects } from "../services/projectService.js"
import { getTaskTimeAssignments } from "../services/taskTimeService.js"
import { getStatistics } from "../services/statisticsService.js"
import { formatTaskDuration } from "../services/taskDuration.js"
import AppLayout from "../components/AppLayout.jsx"
import AttendancePanel from "../components/AttendancePanel.jsx"

function InternDashboard() {
    const [projects, setProjects] = useState(null)
    const [recent, setRecent] = useState([])
    const [totals, setTotals] = useState(null)
    const [error, setError] = useState("")
    const [version, setVersion] = useState(0)
    const refresh = () => setVersion((value) => value + 1)
    useAutoRefresh(refresh)

    useEffect(() => {
        let active = true
        async function loadProjects() {
            try {
                const result = await getProjects()
                if (!active) return
                setProjects(result)
                setError("")
            } catch {
                if (active) setError("Could not load your projects.")
            }
        }
        loadProjects()
        const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" })
        getStatistics({ startDate: today, endDate: today })
            .then(result => { if (active) setTotals(result.totals) })
            .catch(() => { if (active) setTotals(null) })
        getTaskTimeAssignments().then(assignments => {
            if (!active) return
            setRecent(assignments.filter(item => item.lastWorkedAt)
                .sort((a, b) => Date.parse(b.lastWorkedAt) - Date.parse(a.lastWorkedAt))
                .slice(0, 3))
        }).catch(() => { if (active) setRecent([]) })
        return () => { active = false }
    }, [version])

    return (
        <AppLayout>
            <div className="auth-card dashboard-card home-card">
                <h1>Intern home</h1>
                <AttendancePanel onChange={refresh} />
                {totals && (
                    <p className="home-today">
                        <strong>Today</strong>
                        <span>Completed attendance <b>{formatTaskDuration(totals.attendanceDurationMs)}</b></span>
                        <span>Task time <b>{formatTaskDuration(totals.taskDurationMs)}</b></span>
                    </p>
                )}
                {recent.length > 0 && (
                    <section aria-labelledby="recent-tasks">
                        <h2 id="recent-tasks">Recent tasks</h2>
                        <ul className="home-project-list">
                            {recent.map(item => (
                                <li key={item.id}>
                                    <div><strong>{item.taskTitle}</strong><small className="recent-project">{item.projectName}</small></div>
                                    <Link to={`/intern-dashboard/tasks?${new URLSearchParams({
                                        project: item.projectId, assigned: "1", task: item.taskId
                                    })}`} aria-label={`Record time for ${item.taskTitle} in ${item.projectName}`}>Record time</Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                <section aria-labelledby="current-projects">
                    <h2 id="current-projects">My projects</h2>
                    {error && (
                        <div role="alert">
                            <p>{error}</p>
                            <button className="home-retry" type="button" onClick={refresh}>Try again</button>
                        </div>
                    )}
                    {projects === null && !error && <p role="status">Loading your projects…</p>}
                    {projects?.length === 0 && <p>You can check in while you wait for a project. Ask your Supervisor to assign you to one.</p>}
                    {projects?.length > 0 && (
                        <ul className="home-project-list">
                            {projects.map((project) => (
                                <li key={project.id}>
                                    <strong>{project.name}</strong>
                                    <Link to={`/intern-dashboard/tasks?project=${encodeURIComponent(project.id)}&assigned=1`}
                                        aria-label={`My assigned tasks in ${project.name}`}>My assigned tasks</Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </AppLayout>
    )
}

export default InternDashboard
