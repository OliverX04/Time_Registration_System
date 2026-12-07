let pending = 0

export function trackDatabaseWork(handler) {
    // Account requests and scheduled emails must finish against the database they started with.
    return async (...args) => {
        pending += 1
        try {
            return await handler(...args)
        } finally {
            pending -= 1
        }
    }
}

export function hasPendingDatabaseWork() {
    return pending > 0
}
