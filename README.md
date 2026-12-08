# Time Registration System

VIA internship time registration project. The frontend uses React and Vite. The backend uses Node.js, Express and SQLite.

## Run on Windows

For the Windows demo, extract the ZIP, open [START-HERE.html](START-HERE.html) in a browser and follow the instructions for `Setup.cmd`. The manual steps below cover development and custom settings.

### Email on Windows

On first setup, select Off (default), Mailpit, Gmail or custom SMTP. To change the sender later, review the schedules in **Attendance reports** and **Database backups → Weekly backup email**. Disable them for private testing, stop the server, run `Configure email.cmd` and restart with `Start application.cmd`. The backend checks both schedules on startup.

For Gmail, enable 2-Step Verification and generate a separate [App Password](https://myaccount.google.com/apppasswords). Keep your normal Google password unchanged. Setup verifies SMTP login without sending mail. To check delivery, open **Attendance reports → Recipients, delivery and test email**, use **Send test email** and check the signed-in Supervisor’s inbox. For a personal test, use a fresh local installation with only your own test account. Revoke the temporary App Password afterwards.

SMTP credentials are stored locally in `Backend/.env`. Keep this file private. Distribute a clean source archive and never zip an installed copy.

### Manual setup

Tested with Node.js 24.13.0 and npm 11.6.2 on Windows x64. Install Node.js first, then open PowerShell in the repository folder.

### 1. Prepare the backend

```powershell
cd Backend
npm.cmd ci --ignore-scripts
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

The install command uses the native binaries shipped with the pinned packages. It works on the tested Windows setup. If a different platform cannot load a native module, install with `npm.cmd ci` and follow the package's native build requirements.

For a new installation, set `JWT_SECRET` and the first Supervisor's name, email and password in `Backend/.env`. The example credentials are placeholders. A password is required, but there are no strength rules yet. Passwords are hashed before storage.

```powershell
npm.cmd run db:init
npm.cmd run db:seed-supervisor
```

The first-Supervisor script creates one account only when no Supervisor exists. Running it again does not reset an existing account.

SQLite is a library used by the backend. Its database file is created at `Backend/data/database.sqlite`; a separate database server is not needed for local development. Existing databases are migrated automatically when the backend starts. Supervisors can schedule and restore snapshots from [Database backups](docs/database-backup-restore.md). If old accounts have conflicting email addresses after trimming and converting to lowercase, startup stops with a clear error so the addresses can be corrected without merging or deleting accounts.

### 2. Build the frontend and start the server

From the repository folder:

```powershell
cd Frontend
npm.cmd ci
npm.cmd run build
cd ..\Backend
npm.cmd start
```

Open `http://localhost:3100` on the host PC. Node.js serves both the website and its API. Leave `VITE_API_URL` unset for this build so the browser uses the same address for both. Set `PORT` in `Backend/.env` if the server needs a different port.

For another device, choose network access during setup. On the host PC, sign in and use **Supervisor home → Copy link**. If several networks appear, choose the one shared with the Interns. Supervisor invitations have separate private links. Test from a second device. The Windows launcher keeps the host browser on the local address.

To change access later, stop the server, run `Configure network.cmd` and restart. N binds to loopback. Y listens on all IPv4 interfaces, subject to the firewall. Both allow outgoing email. Use test data over HTTP. Arrange HTTPS and a stable address with school IT before using real records.

For local development, start the backend with `npm.cmd start` in `Backend`, then run `npm.cmd run dev` in `Frontend` in another terminal. Open the URL printed by Vite. Its default API address is `http://127.0.0.1:3100`. If you change the development API address or port, set `VITE_API_URL` before starting Vite.

### 3. Run checks

In `Backend`:

```powershell
npm.cmd test
```

The tests start a real HTTP server against temporary databases. They do not modify the normal application database.

In `Frontend`:

```powershell
npm.cmd run lint
npm.cmd run build
```

## Registration

Public registration has four fields: first name, last name, email and password. Names are trimmed. Email addresses are trimmed and stored in lowercase, so capital letters or surrounding spaces cannot create duplicate accounts. The existing database student-number column is not collected by this form.

Validation runs in the browser for quick feedback and on the server for enforcement. New passwords can be short but must contain a non-space character and fit within 72 UTF-8 bytes. Both registration forms ask for confirmation. Passwords are not trimmed. Registration and first-Supervisor setup store salted bcrypt hashes with a cost of 10; login compares the entered password against that hash. Bcrypt considers only the first 72 bytes of a password. Password strength rules and a possible move to Argon2 are separate tasks.

After registration the Intern sees a message explaining that a Supervisor must activate their internship. The red count beside **Interns** opens the waiting list. Activating an internship enables login and sends one email when mail is configured. If delivery fails, the account stays active and the Supervisor sees a reminder to contact the Intern. Ending an internship closes access and cancels existing sessions and password reset links.

The **Attendance** badge counts corrections awaiting review. Interns see new decisions beside **Attendance history**. Read status is stored in the current browser. On small screens the closed menu shows the combined count. Visible pages refresh these counts every 30 seconds and when returning to the tab.

To add another Supervisor, open **Invite Supervisor**, check the recipient and address, then send the invitation. Mailpit captures test invitations locally. If the invitation does not arrive, expand the help below the confirmation to copy the same private link. When email is disabled or fails, the link appears immediately. A valid invitation reserves the address against Intern registration. Creating another invitation for the same email replaces the previous one. The link works once and expires after 24 hours. The recipient chooses their own password.

## Daily use

- Intern Home shows completed attendance and task time separately. Select **Record time** beside a recent task to go straight to its time fields.
- Task notes are visible to Supervisors. They save after a short pause. Wait for **Saved** or use **Retry** if saving fails. Entering times shows a duration preview. Submit the entry when the times are correct.
- Statistics update when you change a date, filter or grouping. Project and task filters affect task hours only.
- A Supervisor can explain a rejected attendance request. The Intern can read the reason in their reviewed requests.
- Report and backup schedules still need confirmation. Before upgrading, keep a separate database backup and follow **Keep your records when updating** in `START-HERE.html`.

## Project management

Supervisors can create, edit and archive projects from their dashboard. A project name is required and has a limit of 100 characters; the optional description has a limit of 2,000 characters. Editing changes the existing project, preserving its identity and related records.

Archiving sets `archived_at`. It removes the project from the default active list and prevents editing or adding tasks. Supervisors can select **Show archived projects** and **View archived tasks** to inspect its retained tasks. Archiving does not delete tasks, assignments, attendance or task-time records. A project with an open Intern assignment cannot be archived until that assignment is ended or moved. Repeating an archive request keeps the original archive timestamp.

Project-management requests check the user's current account and role in the database, as well as their JWT. An old Supervisor token does not give project-management access after that account is disabled, deleted or demoted.

On **Interns**, a Supervisor can add several active projects to the same Intern. Select a project and choose **Add project**. To end one membership, use **End** beside that project and confirm. This closes the Intern's task assignments in that project and preserves their recorded hours. Their other memberships stay active. On Intern Home, each project links to its assigned tasks. Interns with several projects can also switch between them on **Tasks**.

When outgoing mail is configured, both roles can use **Forgot password?** on the login page. Enabled accounts receive a private link valid once for 30 minutes. A replacement cancels the previous link. Wait at least one minute between requests. The page gives the same reply for unknown and disabled accounts. If no message arrives, check spam and ask the host to check outgoing mail. There is no public copy option for resets.

Changing or resetting a password signs that account out on every device. Other users stay signed in. Restoring a database cancels all sessions and outstanding account links.

For a permanent installation, set `APP_BASE_URL` in `Backend/.env` to the approved HTTPS address (scheme and host, optionally a port), then restart. Without it, email links use the shared network address when sharing is on. With sharing off, Gmail, other SMTP providers and Mailpit still work. Open those links on the host PC only. After changing the address, issue fresh links. Do not use HTTP for real account credentials.

### Project API

| Request | Purpose |
| --- | --- |
| `GET /projects` | List active projects. Interns see their current projects. |
| `GET /projects?includeArchived=true` | Include archived projects; Supervisor only. |
| `POST /projects` | Create a project; Supervisor only. |
| `PATCH /projects/:projectId` | Edit name and/or description; Supervisor only. |
| `POST /projects/:projectId/archive` | Archive a project; Supervisor only. |
| `PUT /internships/:internId/project-assignment` | Add the project identified by `projectId` in the request body. Repeating the request keeps one active membership. |
| `POST /internships/:internId/project-assignment/end` | End the membership identified by `projectId` in the request body. |
| `GET /projects/:projectId/tasks` | Read tasks in an accessible project. Supervisors can also view archived tasks. |
| `POST /projects/:projectId/tasks` | Create a task in an active project. |

Create/edit bodies contain `name` and `description`. Validation errors return HTTP 400 with `error` and `fieldErrors`; missing projects return 404; an archive or archived-project conflict returns 409. The server sets the creator from the authenticated account.

## Manual test checklist

1. Submit an empty registration form: field errors should appear. Try a malformed email and an empty password.
2. Register a test Intern. Confirm the login page asks for activation and that a duplicate email with different capitalisation is refused.
3. Sign in as a Supervisor, activate the Intern and confirm the Intern can now sign in. Select **New Project**. Submit an empty name, then create a project with a name and description.
4. Open the project with **View tasks** and create a task.
5. Edit the project's name and description. Its task should remain, and the task selector should show the new name.
6. Select **Archive**, then cancel: the project should remain active. Repeat and confirm: it should leave both active lists.
7. Select **Show archived projects**. **View archived tasks** should show the retained task. Edit and Archive actions should be absent.
8. Restart the backend. The project and archive state should still be present.
9. Assign an active Intern to projects A and B. Sign in as the Intern and switch between them. Check that unassigned project C is inaccessible. Record time in A, then end only assignment A as Supervisor. Confirm that B still works and that A's recorded hours appear in statistics.
10. Invite a test Supervisor. Open the link in a separate browser profile, choose a password and sign in. Confirm the same link cannot be used again.

The automated backend tests also cover archive refusal with active assignments, preservation of recorded history, old-database migration, Intern permission refusal and revoked Supervisor access.

## How a project is saved

`ProjectManagementPanel.jsx` collects the form. `projectService.js` sends an HTTP request with the JWT. `app.js` routes it to `projects.js`, which checks access, validates the fields and writes to SQLite. The JSON response updates the list and refreshes the existing task panel.

`schema.sql` defines a new database; `migrations.js` updates older databases. `app.js` exports the Express application so tests can run it on a temporary port. `index.js` starts the normal server. These are separate steps so tests can exercise the same application without using the normal database or port.
