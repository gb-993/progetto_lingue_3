import { createPortal } from 'react-dom';
import { LazyMotion, domAnimation, m as Animated, AnimatePresence, MotionConfig } from 'motion/react';
import { NOTICE_KINDS } from '../../components/notices';
import { NoticeIcon } from '../../components/Notice';

const STATUS_LABEL = { green: 'Complete', red: 'Incomplete', yellow: 'Needs a check', grey: 'Empty' };
const CORE_SCALE = 1.4;
const VIEWPORT_MARGIN = 8;
const PILL_HEIGHT = 34;
const PILL_GAP = 6;
const ROW_HEIGHT = PILL_HEIGHT + PILL_GAP;
const RAY_LENGTH = 26;
const CHAR_WIDTH = 8.8;
const SPRING = { type: 'spring', stiffness: 750, damping: 38, mass: 0.6 };
const SHRINK = { duration: 0.09, ease: 'easeIn' };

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

function pillBox(x, y, width, side) {
    const left = x - (side === 'start' ? 0 : side === 'end' ? width : width / 2);
    return { left, right: left + width, top: y - PILL_HEIGHT / 2, bottom: y + PILL_HEIGHT / 2 };
}

function placeItems(items, coreRadius) {
    const rightCount = Math.ceil(items.length / 2);
    const tallestColumn = ((rightCount - 1) / 2) * ROW_HEIGHT;
    const arcRadius = Math.max(coreRadius + RAY_LENGTH, tallestColumn + ROW_HEIGHT / 2 + PILL_GAP);

    return items.map((item, i) => {
        const onRight = i < rightCount;
        const row = onRight ? i : i - rightCount;
        const rows = onRight ? rightCount : items.length - rightCount;
        const y = (row - (rows - 1) / 2) * ROW_HEIGHT;
        const x = (onRight ? 1 : -1) * Math.sqrt(arcRadius ** 2 - y ** 2);
        const side = onRight ? 'start' : 'end';
        const width = item.label.length * CHAR_WIDTH + (item.dot || item.notice ? 52 : 28);
        const rayAngle = Math.atan2(y, x);
        const ray = {
            x1: Math.cos(rayAngle) * coreRadius,
            y1: Math.sin(rayAngle) * coreRadius,
            x2: x - Math.sign(x) * 4,
            y2: y,
        };
        return { ...item, x, y, side, ray, box: pillBox(x, y, width, side) };
    });
}

function shiftIntoViewport(items, cx, cy, coreRadius) {
    const bounds = items.reduce(
        (acc, { box }) => ({
            left: Math.min(acc.left, box.left),
            right: Math.max(acc.right, box.right),
            top: Math.min(acc.top, box.top),
            bottom: Math.max(acc.bottom, box.bottom),
        }),
        { left: -coreRadius, right: coreRadius, top: -coreRadius, bottom: coreRadius }
    );
    const fit = (center, low, high, size) => {
        if (center + low < VIEWPORT_MARGIN) return VIEWPORT_MARGIN - (center + low);
        if (center + high > size - VIEWPORT_MARGIN) return Math.max(size - VIEWPORT_MARGIN - (center + high), VIEWPORT_MARGIN - (center + low));
        return 0;
    };
    return {
        dx: fit(cx, bounds.left, bounds.right, window.innerWidth),
        dy: fit(cy, bounds.top, bounds.bottom, window.innerHeight),
    };
}

const ANCHOR_SHIFT = { start: '0%', center: '-50%', end: '-100%' };

function Radial({ square, param, kind, onPick, onKeep, onRelease }) {
    const { cx, cy, w, h, look } = square;
    const coreRadius = (Math.max(w, h) * CORE_SCALE) / 2;
    const items = placeItems(buildItems(param), coreRadius);
    const { dx, dy } = shiftIntoViewport(items, cx, cy, coreRadius);
    const atSquare = { x: -dx, y: -dy };

    return (
        <div className="param-radial" style={{ left: cx + dx, top: cy + dy }}>
            <svg className="param-radial__rays" width="1" height="1" aria-hidden="true">
                {items.map((item, i) => (
                    <Animated.line
                        key={item.key}
                        x1={item.ray.x1}
                        y1={item.ray.y1}
                        x2={item.ray.x2}
                        y2={item.ray.y2}
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1, transition: { duration: 0.12, delay: 0.015 * i } }}
                        exit={{ opacity: 0, transition: SHRINK }}
                    />
                ))}
            </svg>
            <Animated.div
                className="param-radial__core"
                aria-hidden="true"
                style={{ ...look, left: -w / 2, top: -h / 2, width: w, height: h }}
                initial={{ ...atSquare, scale: 1, borderRadius: 4, boxShadow: '0 0px 0px 0px rgba(15,23,42,0)' }}
                animate={{ x: 0, y: 0, scale: CORE_SCALE, borderRadius: Math.min(w, h) / 2, boxShadow: '0 8px 22px 0px rgba(15,23,42,0.32)' }}
                exit={{ ...atSquare, scale: 1, borderRadius: 4, opacity: 0, boxShadow: '0 0px 0px 0px rgba(15,23,42,0)', transition: SHRINK }}
                transition={SPRING}
            >
                {param.id}
            </Animated.div>

            {items.map((item, i) => (
                <Animated.div
                    key={item.key}
                    className="param-radial__item"
                    initial={{ ...atSquare, scale: 0.4, opacity: 0 }}
                    animate={{ x: item.x, y: item.y, scale: 1, opacity: 1, transition: { ...SPRING, delay: 0.015 * i } }}
                    exit={{ ...atSquare, scale: 0.4, opacity: 0, transition: SHRINK }}
                >
                    <button
                        type="button"
                        className="param-radial__pill"
                        style={{ transform: `translate(${ANCHOR_SHIFT[item.side]}, -50%)` }}
                        title={item.questionId ? `Go to question ${item.questionId}` : `Open ${kind} ${param.id}`}
                        onPointerEnter={onKeep}
                        onPointerLeave={onRelease}
                        onClick={() => onPick(param.id, item.questionId)}
                    >
                        {item.dot && (
                            <span
                                className="param-radial__dot"
                                style={{ background: look.background, borderColor: look.borderColor }}
                            />
                        )}
                        {item.notice && <NoticeIcon kind={item.notice} />}
                        {item.label}
                    </button>
                </Animated.div>
            ))}
        </div>
    );
}

export default function ParamRadial({ square, param, kind = 'parameter', onPick, onKeep, onRelease }) {
    return createPortal(
        <LazyMotion features={domAnimation}>
            <MotionConfig reducedMotion="user">
                <AnimatePresence>
                    {square && param && <Radial key={square.key} square={square} param={param} kind={kind} onPick={onPick} onKeep={onKeep} onRelease={onRelease} />}
                </AnimatePresence>
            </MotionConfig>
        </LazyMotion>,
        document.body
    );
}
