import AppLayout from "../components/AppLayout.jsx"
import TaskDefinitionPanel from "../components/TaskDefinitionPanel.jsx"
import { getCurrentUser } from "../services/authService.js"

function Tasks() {
    const user = getCurrentUser()

    return (
        <AppLayout>
            <div className="auth-card dashboard-card">
                <h1>Tasks</h1>
                <TaskDefinitionPanel user={user} />
            </div>
        </AppLayout>
    )
}

export default Tasks
