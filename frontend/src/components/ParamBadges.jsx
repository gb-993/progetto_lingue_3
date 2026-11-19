import { NOTICE_KINDS, isBadge } from './notices';

export default function ParamBadges({ notices = [] }) {
    const badges = notices.filter(isBadge);
    if (!badges.length) return null;
    return (
        <span className="param-badges" aria-hidden="true">
            {badges.map((notice, i) => {
                const kind = NOTICE_KINDS[notice.kind];
                return (
                    <span key={notice.kind} className={`param-badge notice-icon ${kind.className}`} style={{ zIndex: badges.length - i }}>
                        {kind.icon}
                    </span>
                );
            })}
        </span>
    );
}
