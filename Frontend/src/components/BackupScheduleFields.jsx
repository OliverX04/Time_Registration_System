import TimePicker from "./TimePicker.jsx"

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export default function BackupScheduleFields({ id, label, schedule, onChange, disabled }) {
    return (
        <div className="backup-schedule-fields">
            <div className="form-group">
                <label htmlFor={`${id}-frequency`}>Frequency</label>
                <select id={`${id}-frequency`} value={schedule.frequency} disabled={disabled}
                    onChange={event => onChange("frequency", event.target.value)}>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                </select>
            </div>
            {schedule.frequency === "weekly" && (
                <div className="form-group">
                    <label htmlFor={`${id}-weekday`}>Day of the week</label>
                    <select id={`${id}-weekday`} value={schedule.weekday} disabled={disabled}
                        onChange={event => onChange("weekday", Number(event.target.value))}>
                        {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
                    </select>
                </div>
            )}
            <div className="form-group">
                <span>Time ({schedule.timeZone})</span>
                <TimePicker label={`${label} time (${schedule.timeZone})`} value={schedule.time} required
                    disabled={disabled} onChange={value => onChange("time", value)} />
            </div>
        </div>
    )
}
