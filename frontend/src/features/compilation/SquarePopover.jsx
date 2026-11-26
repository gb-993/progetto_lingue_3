import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { NOTICE_KINDS } from '../../components/notices';
import { NoticeIcon } from '../../components/Notice';

const STATUS_LABEL = { green: 'Complete', red: 'Incomplete', yellow: 'Needs a check', grey: 'Empty' };
const GAP = 4;
const VIEWPORT_MARGIN = 8;

function buildItems(param) {
    const notices = (param.notices || []).filter((notice) => NOTICE_KINDS[notice.kind]);
    const targets = param.targets || {};
    const { answered = 0, total = 0 } = param.stats || {};
    const explainedByNotices = param.color === 'yellow' && notices.some((notice) => NOTICE_KINDS[notice.kind].explainsYellow);
    const items = explainedByNotices ? [] : [{
        key: 'status', label: STATUS_LABEL[param.color] || 'Empty', dot: true,
        questionId: param.color === 'red' ? targets.unfinished : undefined,
    }];
    for (const notice of notices) {
        const kind = NOTICE_KINDS[notice.kind];
        items.push({
            key: notice.kind,
            label: kind.label(notice.count),
            dot: !kind.className,
            notice: kind.className ? notice.kind : undefined,
            questionId: notice.question_id || undefined,
        });
    }
    items.push({ key: 'progress', label: `${answered}/${total} answered`, questionId: targets.unanswered || undefined });
    return items;
}

function placeNextTo(rect, panel) {
    const { width, height } = panel.getBoundingClientRect();
    const below = rect.bottom + GAP;
    const fitsBelow = below + height <= window.innerHeight - VIEWPORT_MARGIN;
    const top = fitsBelow ? below : Math.max(VIEWPORT_MARGIN, rect.top - GAP - height);
    const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, window.innerWidth - VIEWPORT_MARGIN - width));
    panel.style.top = `${top}px`;
    panel.style.left = `${left}px`;
}

function moveFocus(event, panel, square) {
    const buttons = [...panel.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        buttons[(index + step + buttons.length) % buttons.length].focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
        event.preventDefault();
        square.focus();
    }
}

export default function SquarePopover({ popover, param, kind = 'parameter', onPick }) {
    const { target, panelRef, keep, hide } = popover;

    useLayoutEffect(() => {
        if (target && param && panelRef.current) placeNextTo(target.rect, panelRef.current);
    }, [target, param, panelRef]);

    if (!target || !param) return null;

    return createPortal(
        <div
            ref={panelRef}
            className="square-popover"
            role="menu"
            aria-label={`${param.id} details`}
            onPointerEnter={keep}
            onPointerLeave={hide}
            onFocus={keep}
            onBlur={hide}
            onKeyDown={(e) => moveFocus(e, panelRef.current, target.el)}
        >
            {buildItems(param).map((item) => (
                <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    className="square-popover__item"
                    title={item.questionId ? `Go to question ${item.questionId}` : `Open ${kind} ${param.id}`}
                    onClick={() => onPick(param.id, item.questionId)}
                >
                    {item.dot && <span className="notice-icon" style={{ '--notice-bg': target.dotColor }} aria-hidden="true" />}
                    {item.notice && <NoticeIcon kind={item.notice} withSymbol />}
                    {item.label}
                </button>
            ))}
        </div>,
        document.body
    );
}
