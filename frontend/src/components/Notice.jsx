import { NOTICE_KINDS } from './notices';

export function NoticeIcon({ kind, title, className = '', style, withSymbol = false }) {
    const a11y = title ? { role: 'img', 'aria-label': title, title } : { 'aria-hidden': true };
    return (
        <span className={`notice-icon ${NOTICE_KINDS[kind].className} ${className}`} style={style} {...a11y}>
            {withSymbol && NOTICE_KINDS[kind].icon}
        </span>
    );
}

export function ConflictMark() {
    return <NoticeIcon kind="conflict" title={NOTICE_KINDS.conflict.legend} withSymbol />;
}

export function UncertainMark() {
    return <span className="uncertain-mark" title="Uncertain final value: passed on to the parameters that depend on it">?</span>;
}

export function NoticeToggle({ kind, on, onChange, title }) {
    const { className, toggleLabel } = NOTICE_KINDS[kind];
    if (!onChange) {
        return (
            <span className={`notice-toggle ${className}`} title={title}>
                <NoticeIcon kind={kind} />
                <span className="small">{toggleLabel}</span>
            </span>
        );
    }
    return (
        <label className={`notice-toggle ${className}`} title={title}>
            <input type="checkbox" checked={!!on} onChange={(e) => onChange(e.target.checked)} />
            <span className={on ? 'small' : 'small muted'}>{toggleLabel}</span>
        </label>
    );
}
