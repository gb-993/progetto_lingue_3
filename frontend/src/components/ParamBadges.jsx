import { isBadge } from './notices';
import { NoticeIcon } from './Notice';

export default function ParamBadges({ notices = [] }) {
    const badges = notices.filter(isBadge);
    if (!badges.length) return null;
    return (
        <span className="param-badges" aria-hidden="true">
            {badges.map((notice, i) => (
                <NoticeIcon key={notice.kind} kind={notice.kind} className="param-badge" style={{ zIndex: badges.length - i }} withSymbol />
            ))}
        </span>
    );
}
