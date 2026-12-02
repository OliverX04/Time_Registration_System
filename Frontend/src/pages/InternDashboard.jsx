import { useState, useEffect } from "react"
import { Link } from "react-router-dom"
import { getProjects } from "../services/projectService.js"
import AppLayout from "../components/AppLayout.jsx"
import AttendancePanel from "../components/AttendancePanel.jsx"

function InternDashboard() {
    const [projects, setProjects] = useState(null)
    const [error, setError] = useState("")
    const [version, setVersion] = useState(0)

    useEffect(() => {
        let currentLoad = 0
        let active = true
        async function loadProject() {
            const load = ++currentLoad
            setProjects(null)
            setError("")
            try {
                const result = await getProjects()
                if (active && load === currentLoad) setProjects(result)
            } catch {
                if (active && load === currentLoad) setError("Could not load your project.")
            }
        }
        loadProject()
        window.addEventListener("focus", loadProject)
        return () => {
            active = false
            window.removeEventListener("focus", loadProject)
        }
    }, [version])

    return (
        <AppLayout>
            <div className="auth-card dashboard-card home-card">
                <h1>Intern home</h1>
                <AttendancePanel />
                <section aria-labelledby="current-project">
                    <h2 id="current-project">Current project</h2>
                    {error && (
                        <div role="alert">
                            <p>{error}</p>
                            <button className="home-retry" type="button" onClick={() => setVersion((value) => value + 1)}>Try again</button>
                        </div>
                    )}
                    {projects === null && !error && <p role="status">Loading your project…</p>}
                    {projects?.length === 0 && <p>You can check in while you wait for a project. Ask your Supervisor to assign you to one.</p>}
                    {projects?.length > 0 && (
                        <>
                            <p>{projects[0].name}</p>
                            <Link to="/intern-dashboard/tasks?assigned=1">My assigned tasks</Link>
                        </>
                    )}
                </section>
            </div>
        </AppLayout>
    )
}

export default InternDashboard
