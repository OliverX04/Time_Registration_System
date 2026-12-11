import { useEffect } from "react"
import { createBrowserRouter, createRoutesFromElements, Route, Navigate, Outlet, RouterProvider, useBlocker, useLocation } from "react-router-dom"
import { confirmDiscard } from "./hooks/useUnsavedChanges.js"
import { getToken } from "./services/authService.js"
import Register from "./pages/Register.jsx"
import Login from "./pages/Login.jsx"
import ForgotPassword from "./pages/ForgotPassword.jsx"
import ResetPassword from "./pages/ResetPassword.jsx"
import InternDashboard from "./pages/InternDashboard.jsx"
import SupervisorDashboard from "./pages/SupervisorDashboard.jsx"
import Projects from "./pages/Projects.jsx"
import Tasks from "./pages/Tasks.jsx"
import AttendanceHistory from "./pages/AttendanceHistory.jsx"
import AttendanceCorrectionHistory from "./pages/AttendanceCorrectionHistory.jsx"
import AttendanceCorrectionRequest from "./pages/AttendanceCorrectionRequest.jsx"
import AttendanceManagement from "./pages/AttendanceManagement.jsx"
import AttendanceReports from "./pages/AttendanceReports.jsx"
import Statistics from "./pages/Statistics.jsx"
import Interns from "./pages/Interns.jsx"
import ChangePassword from "./pages/ChangePassword.jsx"
import DatabaseBackups from "./pages/DatabaseBackups.jsx"
import ProtectedRoute from "./components/ProtectedRoute.jsx"
import RegisterSupervisor from "./pages/RegisterSupervisor.jsx"
import AcceptSupervisorInvitation from "./pages/AcceptSupervisorInvitation.jsx"
import "./styles/auth.css"

function Navigation() {
    const { pathname } = useLocation()
    useBlocker(({ currentLocation, nextLocation }) =>
        currentLocation.pathname !== nextLocation.pathname && Boolean(getToken()) && !confirmDiscard()
    )

    useEffect(() => {
        const name = pathname.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ")
        const title = { login: "Sign in", register: "Register", "register supervisor": "Invite Supervisor",
            "intern dashboard": "Intern home", "supervisor dashboard": "Supervisor home",
            corrections: "Reviewed requests", backups: "Database backups" }[name] || name
        document.title = title ? title[0].toUpperCase() + title.slice(1) + " | Time Registration" : "Time Registration"
    }, [pathname])

    return <Outlet />
}

const router = createBrowserRouter(createRoutesFromElements(
    <Route element={<Navigation />}>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/accept-invitation" element={<AcceptSupervisorInvitation />} />
        <Route
            path="/register"
            element={<Register />}
        />

        <Route
            path="/login"
            element={<Login />}
        />

        <Route
            path="/change-password"
            element={
                <ProtectedRoute>
                    <ChangePassword />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <InternDashboard />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <SupervisorDashboard />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/tasks"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <Tasks />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/attendance-history"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <AttendanceHistory />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/attendance-history/corrections"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <AttendanceCorrectionHistory />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/attendance-history/request-correction"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <AttendanceCorrectionRequest />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/statistics"
            element={
                <ProtectedRoute requiredRole="INTERN">
                    <Statistics />
                </ProtectedRoute>
            }
        />

        <Route
            path="/intern-dashboard/task-time"
            element={<Navigate to="/intern-dashboard/tasks" replace />}
        />

        <Route
            path="/supervisor-dashboard/projects"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <Projects />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/interns"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <Interns />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/register-supervisor"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <RegisterSupervisor />
                </ProtectedRoute>
            }
        />


        <Route
            path="/supervisor-dashboard/attendance"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <AttendanceManagement />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/attendance-reports"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <AttendanceReports />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/attendance/corrections"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <AttendanceCorrectionHistory supervisor />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/tasks"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <Tasks />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/statistics"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <Statistics />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/backups"
            element={
                <ProtectedRoute requiredRole="SUPERVISOR">
                    <DatabaseBackups />
                </ProtectedRoute>
            }
        />

        <Route
            path="/supervisor-dashboard/task-assignments"
            element={<Navigate to="/supervisor-dashboard/tasks" replace />}
        />

        <Route
            path="/"
            element={<Navigate to="/login" />}
        />
    </Route>
))

function App() {
    return <RouterProvider router={router} />
}

export default App
