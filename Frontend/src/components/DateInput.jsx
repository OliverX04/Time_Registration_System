import { useId, useRef, useState } from "react"
import { formatDate, parseDateInput } from "../services/dateFormat.js"
import "../styles/dateInput.css"

export default function DateInput({ value, defaultValue = "", onChange, name, min, max, showErrorOnBlur, onValidityChange, ...inputProps }) {
    const [internalValue, setInternalValue] = useState(defaultValue)
    const [draft, setDraft] = useState(null)
    const [showError, setShowError] = useState(false)
    const errorId = useId()
    const textInput = useRef(null)
    const calendar = useRef(null)
    const date = value ?? internalValue
    const text = draft?.source === date ? draft.text : formatDate(date)
    const error = validateDate(text, min, max)
    const visibleError = showErrorOnBlur && showError && error
    const description = [inputProps["aria-describedby"], visibleError && errorId].filter(Boolean).join(" ")
    const canOpenCalendar = typeof HTMLInputElement !== "undefined" && typeof HTMLInputElement.prototype.showPicker === "function"

    function updateText(nextText) {
        const valid = !validateDate(nextText, min, max)
        onValidityChange?.(valid)
        if (!valid) {
            setDraft({ source: date, text: nextText })
            return
        }
        const nextDate = parseDateInput(nextText) ?? ""
        setDraft(null)
        setShowError(false)
        if (value === undefined) setInternalValue(nextDate)
        onChange?.(nextDate)
    }

    function openCalendar() {
        try {
            calendar.current.showPicker()
        } catch {
            textInput.current.focus()
        }
    }

    return (
        <>
            <div className="date-input">
                <input {...inputProps} type="text" autoComplete="off" maxLength={10} placeholder="DD/MM/YYYY"
                    value={text} onChange={(event) => updateText(event.target.value)}
                    aria-invalid={visibleError ? true : inputProps["aria-invalid"]} aria-describedby={description || undefined}
                    onBlur={(event) => {
                        if (showErrorOnBlur) setShowError(Boolean(error))
                        inputProps.onBlur?.(event)
                    }}
                    ref={(input) => {
                        textInput.current = input
                        input?.setCustomValidity(error)
                    }} />
                {name && <input type="hidden" name={name} value={date} disabled={inputProps.disabled} />}
                {canOpenCalendar && <>
                    <input className="date-input-calendar" type="date" ref={calendar} aria-hidden="true" tabIndex={-1}
                        value={error ? "" : date} min={min} max={max} disabled={inputProps.disabled}
                        onChange={(event) => updateText(formatDate(event.target.value))} />
                    <button className="date-input-button" type="button" aria-label="Open calendar" disabled={inputProps.disabled}
                        onClick={openCalendar}>▦</button>
                </>}
            </div>
            {showErrorOnBlur && error && !visibleError && <small>Enter a date in DD/MM/YYYY format.</small>}
            {visibleError && <small className="date-input-error" id={errorId} role="alert">{error}</small>}
        </>
    )
}

function validateDate(text, min, max) {
    if (!text) return ""
    const date = parseDateInput(text)
    if (!date) return "Enter a valid date in DD/MM/YYYY format."
    if (min && date < min) return `Enter a date on or after ${formatDate(min)}.`
    if (max && date > max) return `Enter a date on or before ${formatDate(max)}.`
    return ""
}
