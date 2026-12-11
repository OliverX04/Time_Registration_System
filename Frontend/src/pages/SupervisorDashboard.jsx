import ShareLink from "../components/ShareLink.jsx"
import { Link } from "react-router-dom"
import AppLayout from "../components/AppLayout.jsx"

function SupervisorDashboard() {
    return (
        <AppLayout>
            {({ counts, error }, retry) => (
                <div className="auth-card dashboard-card home-card">
                    <h1>Supervisor home</h1>
                    <h2>Needs attention</h2>
                    {error && (
                        <div role="alert">
                            <p>{error}</p>
                            <button type="button" className="home-retry" onClick={retry}>Try again</button>
                        </div>
                    )}
                    {!counts && !error && <p role="status">Loading counts…</p>}
                    <div className="dashboard-shortcut-grid">
                        <Link className="dashboard-shortcut" to="/supervisor-dashboard/interns?status=awaiting">
                            <span className="home-count" aria-hidden={!counts}>{counts?.awaitingActivation ?? "—"}</span>
                            <strong>Interns awaiting activation</strong>
                        </Link>
                        <Link className="dashboard-shortcut" to="/supervisor-dashboard/attendance">
                            <span className="home-count" aria-hidden={!counts}>{counts?.pendingCorrections ?? "—"}</span>
                            <strong>Attendance requests to review</strong>
                        </Link>
                    </div>
                    <section>
                        <h2>Share the app</h2>
                        <ShareLink />
                    </section>
                </div>
            )}
        </AppLayout>
    )
}

export default SupervisorDashboard
