const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/
const displayDatePattern = /^(\d{2})\/(\d{2})\/(\d{4})$/
const dateOptions = { day: "2-digit", month: "2-digit", year: "numeric" }
const localDateFormat = new Intl.DateTimeFormat("en-GB", dateOptions)
const localTimeFormat = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
})
const localTimeWithSeconds = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
})

export function formatDate(value, timeZone) {
    if (!value) return ""
    const isoDate = typeof value === "string" && value.match(isoDatePattern)
    if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return "—"
    const formatter = timeZone ? new Intl.DateTimeFormat("en-GB", { ...dateOptions, timeZone }) : localDateFormat
    return formatter.format(date)
}

export function formatDateTime(value, seconds = true) {
    const date = new Date(value)
    if (!value || Number.isNaN(date.getTime())) return "—"
    const timeFormat = seconds ? localTimeWithSeconds : localTimeFormat
    return `${formatDate(date)}, ${timeFormat.format(date)}`
}

export function parseDateInput(text) {
    const match = text.match(displayDatePattern)
    if (!match || match[3] === "0000") return null
    const iso = `${match[3]}-${match[2]}-${match[1]}`
    const date = new Date(`${iso}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null
}
