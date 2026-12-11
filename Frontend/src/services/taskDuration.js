export function formatTaskDuration(durationMs) {
    if (!durationMs) return "0m"
    const totalMinutes = Math.floor(durationMs / 60000)
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60

    if (!hours) return `${minutes}m`
    return minutes ? `${hours}h ${minutes}m` : `${hours}h`
}
