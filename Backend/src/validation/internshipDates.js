const timeZone = "Europe/Copenhagen"
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
})
const offsetFormatter = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })

export function copenhagenDate(value) {
    const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]))
    return `${parts.year}-${parts.month}-${parts.day}`
}

export function isCalendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const midnight = Date.parse(`${value}T00:00:00.000Z`)
    return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === value
}

function offsetAt(timestamp) {
    const offset = offsetFormatter.formatToParts(new Date(timestamp)).find((part) => part.type === "timeZoneName").value
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offset)
    const minutes = match ? (Number(match[2]) * 60 + Number(match[3] || 0)) * (match[1] === "+" ? 1 : -1) : 0
    return minutes * 60 * 1000
}

export function copenhagenTimestamp(date, time = "00:00") {
    const wallTime = Date.parse(`${date}T${time}:00.000Z`)
    // Start with the offset before the clock change. This selects the first
    // repeated autumn hour and moves a nonexistent spring time forward one hour.
    const first = wallTime - offsetAt(Date.parse(date))
    const adjusted = wallTime - offsetAt(first)
    return new Date(adjusted + offsetAt(adjusted) === wallTime ? adjusted : first).toISOString()
}

export function parseStartDate(value) {
    if (!isCalendarDate(value) || value > copenhagenDate(new Date())) return null
    return copenhagenTimestamp(value)
}
