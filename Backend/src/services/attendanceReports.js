import db from "../database/db.js"
import { copenhagenTimestamp, isCalendarDate } from "../validation/internshipDates.js"

const validTime = value => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

export function getReportSettings() {
    const row = db.prepare("SELECT enabled, send_at, weekdays, skips FROM report_schedule WHERE singleton_key = 1").get()
    if (!row) return { enabled: false, cutoff: "09:00", weekdays: [1, 2, 3, 4, 5], skips: [] }

    return {
        enabled: Boolean(row.enabled),
        cutoff: validTime(row.send_at) ? row.send_at : "09:00",
        weekdays: JSON.parse(row.weekdays),
        skips: JSON.parse(row.skips)
    }
}

export function saveReportSettings(userId, settings) {
    const { enabled, cutoff, weekdays, skips } = settings ?? {}
    if (typeof enabled !== "boolean" || !validTime(cutoff)) return "Choose a valid cut-off time."
    if (!Array.isArray(weekdays) || !weekdays.length || new Set(weekdays).size !== weekdays.length ||
        !weekdays.every(day => Number.isInteger(day) && day >= 1 && day <= 7)) {
        return "Select at least one reporting day."
    }
    if (!Array.isArray(skips) || !skips.every(range => isCalendarDate(range?.from) &&
        isCalendarDate(range.to) && range.from <= range.to && typeof (range.reason ?? "") === "string")) {
        return "Check the start and end dates of each skipped period."
    }

    const periods = skips.map(({ from, to, reason }) => ({ from, to, reason: reason?.trim() || "" }))
    // Older databases require recipient_email. The current recipients come from Supervisor accounts.
    db.prepare(`
        INSERT INTO report_schedule (configured_by_user_id, recipient_email, enabled, send_at, weekdays, skips)
        VALUES (?, '', ?, ?, ?, ?)
        ON CONFLICT(singleton_key) DO UPDATE SET
            configured_by_user_id = excluded.configured_by_user_id, enabled = excluded.enabled,
            send_at = excluded.send_at, weekdays = excluded.weekdays, skips = excluded.skips
    `).run(userId, Number(enabled), cutoff, JSON.stringify([...weekdays].sort()), JSON.stringify(periods))
    return null
}

export function previewReport(date, settings = getReportSettings(), now = new Date()) {
    const cutoff = copenhagenTimestamp(date, settings.cutoff)
    const beforeCutoff = now.getTime() < Date.parse(cutoff)
    const weekday = new Date(date).getUTCDay() || 7
    const skip = settings.skips.find(range => range.from <= date && date <= range.to)
    if (skip) return { missing: [], skipReason: skip.reason || "This date is skipped.", beforeCutoff }
    if (!settings.weekdays.includes(weekday)) {
        return { missing: [], skipReason: "No report is scheduled on this weekday.", beforeCutoff }
    }

    const missing = db.prepare(`
        SELECT u.first_name AS firstName, u.last_name AS lastName
        FROM internship i JOIN user_account u ON u.id = i.intern_id
        WHERE u.role = 'INTERN'
          AND julianday(i.started_at) <= julianday(@cutoff)
          AND (i.ended_at IS NULL OR julianday(i.ended_at) > julianday(@cutoff))
          AND NOT EXISTS (
              SELECT 1 FROM attendance_session a
              WHERE a.internship_id = i.id
                AND julianday(a.checked_in_at) BETWEEN julianday(@midnight) AND julianday(@cutoff)
          )
        ORDER BY u.first_name COLLATE NOCASE, u.last_name COLLATE NOCASE
    `).all({ midnight: copenhagenTimestamp(date), cutoff })

    return { missing, skipReason: null, beforeCutoff }
}
