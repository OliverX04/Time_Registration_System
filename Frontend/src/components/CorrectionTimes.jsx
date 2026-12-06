import { useState } from "react"
import { toCorrectionInput } from "../services/correctionTimes.js"
import TimePicker from "./TimePicker.jsx"

export default function CorrectionTimes({ start, end, startLabel, endLabel, disabled }) {
    return (
        <div className="attendance-form-times">
            <CorrectionDateTime name="start" label={startLabel} timestamp={start} disabled={disabled} />
            <CorrectionDateTime name="end" label={endLabel} timestamp={end} disabled={disabled} />
        </div>
    )
}

function CorrectionDateTime({ name, label, timestamp, disabled }) {
    const [date, initialTime = ""] = toCorrectionInput(timestamp).split("T")
    const [time, setTime] = useState(initialTime)

    return (
        <fieldset className="correction-date-time" disabled={disabled}>
            <legend>{label}</legend>
            <label className="form-group">
                Date
                <input type="date" name={`${name}Date`} defaultValue={date} required />
            </label>
            <div className="form-group">
                <span>Time (24h)</span>
                <TimePicker label={`${label} time (24h)`} name={`${name}Time`}
                    value={time} onChange={setTime} required disabled={disabled} />
            </div>
        </fieldset>
    )
}
