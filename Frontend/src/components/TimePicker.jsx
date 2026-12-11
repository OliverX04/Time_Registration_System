import DateInput from "./DateInput.jsx"
import "../styles/timePicker.css"

const hours = timeOptions(24)
const minutes = timeOptions(60)

function timeOptions(count) {
    return Array.from({ length: count }, (_, index) => String(index).padStart(2, "0"))
}

export default function TimePicker({ label, name, value, onChange, required, disabled, autoFocus, ...accessibility }) {
    const [hour = "", minute = ""] = value.split(":")

    return (
        <div className="time-picker" role="group" aria-label={label}>
            <select autoFocus={autoFocus} aria-label={`${label} hours`} value={hour} required={required} disabled={disabled}
                onChange={(event) => onChange(joinTime(event.target.value, minute))} {...accessibility}>
                <option value="">HH</option>
                {hours.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <span aria-hidden="true">:</span>
            <select aria-label={`${label} minutes`} value={minute} required={required} disabled={disabled}
                onChange={(event) => onChange(joinTime(hour, event.target.value))} {...accessibility}>
                <option value="">MM</option>
                {minutes.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
        </div>
    )
}

function joinTime(hour, minute) {
    return hour || minute ? `${hour}:${minute}` : ""
}

export function DateTimePicker({ id, label, value, onChange, onValidityChange, required, disabled, autoFocus, ...accessibility }) {
    const [date = "", time = ""] = value.split("T")
    const needsCompleteValue = required || Boolean(date || time)

    function update(date, time) {
        onChange(date || time ? `${date}T${time}` : "")
    }

    return (
        <div className="date-time-picker">
            <DateInput id={id} value={date} showErrorOnBlur onValidityChange={onValidityChange} required={needsCompleteValue}
                disabled={disabled} autoFocus={autoFocus} {...accessibility}
                onChange={(value) => update(value, time)} />
            <TimePicker label={`${label} time (24h)`} value={time} onChange={(value) => update(date, value)}
                required={needsCompleteValue} disabled={disabled} {...accessibility} />
        </div>
    )
}
