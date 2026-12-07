import { useCallback, useId, useLayoutEffect } from "react"

// Several editors may be open. Keep only their IDs here, never the contents.
const drafts = new Set()

function warnOnClose(event) {
    event.preventDefault()
    event.returnValue = true
}

export function confirmDiscard() {
    return drafts.size === 0 || window.confirm("Discard unsaved changes? Choose Cancel to stay and keep editing.")
}

export default function useUnsavedChanges(dirty) {
    const id = useId()
    const clear = useCallback(() => {
        drafts.delete(id)
        if (!drafts.size) window.removeEventListener("beforeunload", warnOnClose)
    }, [id])

    useLayoutEffect(() => {
        if (!dirty) return
        drafts.add(id)
        window.addEventListener("beforeunload", warnOnClose)
        return clear
    }, [dirty, id, clear])

    return clear
}
