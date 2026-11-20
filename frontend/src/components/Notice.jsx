import { NOTICE_KINDS } from './notices';

export function NoticeIcon({ kind, title }) {
    const { icon, className } = NOTICE_KINDS[kind];
    return (
        <span className={`notice-icon notice-icon--small ${className}`} role="img" aria-label={title} title={title}>
            {icon}
        </span>
    );
}

export function NoticeToggle({ kind, on, onChange, title, disabled = false, style }) {
    const { icon, className, toggleLabel } = NOTICE_KINDS[kind];
    const buttonClass = `notice-toggle__btn ${className}${on ? ' is-on' : ''}`;
    return (
        <span className="notice-toggle" style={style}>
            {onChange ? (
                <button
                    type="button"
                    className={buttonClass}
                    aria-pressed={!!on}
                    aria-label={toggleLabel}
                    title={title}
                    onClick={() => onChange(!on)}
                    disabled={disabled}
                >
                    {icon}
                </button>
            ) : (
                <span className={buttonClass} title={title} aria-hidden="true">{icon}</span>
            )}
            <span className="small muted">{toggleLabel}</span>
        </span>
    );
}
