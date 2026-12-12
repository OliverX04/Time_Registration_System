# Database backup and restore

## Restore from the Supervisor dashboard

Select **Backup now** to save the current database immediately. The new **Manual backup** appears in the restore point list and supports restore and deletion.

1. Sign in as an enabled Supervisor and open **Database backups**.
2. Under **Restore**, select a restore point and confirm **Restore database**. Changes made after that point are rolled back, including changes to accounts and passwords.
3. Sign in again with credentials that were valid at the selected point. Check the expected projects, attendance and task-time entries.

The server validates the chosen copy and saves a **Before restore** snapshot of the current database before replacing it. To undo a restore, select that snapshot after signing in again. Restoring or loading a database signs everyone out and cancels outstanding Supervisor invitations and password reset links. Request a fresh link if needed.

To remove a snapshot, open the restore point list, select the trash icon beside the snapshot, and confirm deletion. Deleting a snapshot removes that restore point and prevents the scheduler from recreating the same run.

## Load a database file

Under **Database backups → Restore**, choose a standalone SQLite backup from your device and select **Load database**. The file must have a compatible Time Registration System schema, contain an enabled Supervisor, and be 32 MB or smaller. Use a snapshot from **Back up now** when copying a database that runs in WAL mode.

Backups made before password recovery was added still work if the rest of the schema matches. The server adds the missing table to the restored copy.

Loading replaces the current database, including accounts. The server saves a **Before restore** snapshot and signs everyone out after a successful load. Sign in with an account from the loaded file. To undo, sign in as a Supervisor in the loaded database and restore the **Before restore** snapshot.

## Automatic backups

In **Database backups → Local backups**, select **Daily** or **Weekly**, set the time and choose a weekday for weekly backups. Times use `Europe/Copenhagen`. The default is daily at 02:00. A saved schedule takes effect at its next scheduled time and remains active after a restore.

The backend checks at startup and every minute, beginning once an enabled Supervisor exists. After downtime it catches up with one snapshot for the latest due run. The date and time shown in the dashboard indicate when the snapshot was actually created.

Snapshots are kept beside the SQLite database in `<database path>.backups`. The default is `Backend/data/database.sqlite.backups`. The files contain account data, password hashes and time records. Keep this directory on persistent, access-restricted storage. Copies on the same disk share its failure risk. Use separate protected storage if recovery from disk loss is required.

Use a single backend instance for this SQLite database. Restore briefly holds database access while the backend swaps files. If the dashboard reports a busy database, retry when the current request finishes. When a restore fails, check the backend logs before retrying. Snapshots are retained until removed by the operator.

## Backup email

In **Database backups → Backup email**, enable sending, select **Daily** or **Weekly**, set the time and choose a weekday for weekly emails. All times use `Europe/Copenhagen`. The default is Friday at 15:00. Select one or more active Supervisors or enter one additional mailbox, then select **Save email settings**. Changes take effect at the next scheduled time. Local backups keep their own schedule.

Each address receives a separate message with the same standalone `.sqlite` attachment. The file contains personal records and password hashes. Choose mailboxes authorized to hold the full database. To recover, save the attachment and use **Load database**. The snapshot is also available in the local restore list if your provider rejects the attachment.

The backend catches up on the latest due run after downtime. Mailpit captures messages locally. SMTP uses the configured sender. Reload **Database backups** to see how many messages the mail server accepted, rejected or left unconfirmed. The backend retries definite failures hourly until the next run. For an unconfirmed submission, check the mailbox before sharing a copy manually.

Recipient selections and delivery history are stored alongside local backups on the host. A database restore keeps them. The backend skips disabled Supervisors. Select a Supervisor again after their email address changes. The additional address remains active until you remove it or turn off the schedule.
