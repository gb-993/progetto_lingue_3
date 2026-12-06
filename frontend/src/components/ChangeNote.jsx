const HIDDEN_PREFIXES = ['Test edit', 'Test new question', 'DEACTIVATED'];

const headerStyle = { display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', minHeight: '1.6rem', marginBottom: '.2rem' };
const bodyHeight = '6.5rem';

export default function ChangeNote({ enabled, noteLabel, notePlaceholder, value, onChange, isMinor, onMinorChange, logsTitle, logs, historyLink }) {
    return (
        <div className="form-pair">
            <div>
                <div style={headerStyle}>
                    <label className="form-label" style={{ margin: 0 }}>{noteLabel}</label>
                    <label
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: 'var(--fs-sm)',
                            opacity: enabled ? 1 : 0.5, cursor: enabled ? 'pointer' : 'not-allowed',
                        }}
                        title="If checked, this entry will be excluded from change history (dashboard and edit pages)"
                    >
                        <input type="checkbox" checked={isMinor} disabled={!enabled} onChange={e => onMinorChange(e.target.checked)} />
                        <span>Minor change</span>
                    </label>
                </div>
                <textarea
                    value={value}
                    onChange={e => onChange(e.target.value)}
                    disabled={!enabled}
                    placeholder={enabled ? notePlaceholder : 'Edit at least one field to add a note'}
                    style={{
                        width: '100%',
                        height: bodyHeight,
                        resize: 'none',
                        borderColor: enabled && !value.trim() ? 'var(--brand)' : undefined,
                        cursor: enabled ? 'text' : 'not-allowed',
                        opacity: enabled ? 1 : 0.7,
                    }}
                />
            </div>
            {logs && <LatestChanges title={logsTitle} logs={logs} historyLink={historyLink} />}
        </div>
    );
}

function LatestChanges({ title, logs, historyLink }) {
    const visibleLogs = logs
        .filter(log => !HIDDEN_PREFIXES.some(prefix => log.change_note.startsWith(prefix)))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return (
        <div>
            <div style={headerStyle}>
                <span className="form-label" style={{ margin: 0 }}>{title}</span>
                {historyLink && <span style={{ marginLeft: 'auto', fontSize: 'var(--fs-sm)' }}>{historyLink}</span>}
            </div>
            <div style={{
                height: bodyHeight, overflowY: 'auto',
                border: '1px solid var(--border)', borderRadius: '5px', padding: '.3rem .45rem',
                display: 'flex', flexDirection: 'column', gap: '0.4rem',
            }}>
                {visibleLogs.map(log => (
                    <div key={log.id} style={{ fontSize: 'var(--fs-sm)', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem' }}>
                        <strong style={{ color: 'var(--link)' }}>{new Date(log.created_at).toLocaleDateString()}</strong>: {log.change_note}
                    </div>
                ))}
                {visibleLogs.length === 0 && (
                    <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>No recent changes recorded.</span>
                )}
            </div>
        </div>
    );
}
