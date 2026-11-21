const HIDDEN_PREFIXES = ['Test edit', 'Test new question', 'DEACTIVATED'];

export default function ChangeNote({ enabled, noteLabel, notePlaceholder, value, onChange, isMinor, onMinorChange, logsTitle, logs }) {
    return (
        <div className="form-pair">
            <div>
                <label className="form-label">{noteLabel}</label>
                <textarea
                    value={value}
                    onChange={e => onChange(e.target.value)}
                    rows="3"
                    disabled={!enabled}
                    placeholder={enabled ? notePlaceholder : 'Edit at least one field to add a note'}
                    style={{
                        width: '100%',
                        borderColor: enabled && !value.trim() ? 'var(--brand)' : undefined,
                        cursor: enabled ? 'text' : 'not-allowed',
                        opacity: enabled ? 1 : 0.7,
                    }}
                />
                <label
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.3rem', fontSize: '0.82rem',
                        opacity: enabled ? 1 : 0.5, cursor: enabled ? 'pointer' : 'not-allowed',
                    }}
                    title="If checked, this entry will be excluded from change history (dashboard and edit pages)"
                >
                    <input type="checkbox" checked={isMinor} disabled={!enabled} onChange={e => onMinorChange(e.target.checked)} />
                    <span>Minor change</span>
                    {enabled && isMinor && <span className="muted" style={{ fontStyle: 'italic' }}>— hidden from change history</span>}
                </label>
            </div>
            {logs && <LatestChanges title={logsTitle} logs={logs} />}
        </div>
    );
}

function LatestChanges({ title, logs }) {
    const visibleLogs = logs
        .filter(log => !HIDDEN_PREFIXES.some(prefix => log.change_note.startsWith(prefix)))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return (
        <div style={{ maxHeight: '130px', overflowY: 'auto' }}>
            <h5 style={{ marginTop: 0, marginBottom: '0.4rem' }}>{title}</h5>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {visibleLogs.map(log => (
                    <div key={log.id} style={{ fontSize: '0.8rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem' }}>
                        <strong style={{ color: 'var(--link)' }}>{new Date(log.created_at).toLocaleDateString()}</strong>: {log.change_note}
                    </div>
                ))}
                {visibleLogs.length === 0 && (
                    <span className="muted" style={{ fontSize: '0.8rem' }}>No recent changes recorded.</span>
                )}
            </div>
        </div>
    );
}
