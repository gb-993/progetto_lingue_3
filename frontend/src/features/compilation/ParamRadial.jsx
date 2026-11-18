import { createPortal } from 'react-dom';
import { LazyMotion, domAnimation, m as Animated, AnimatePresence, MotionConfig } from 'motion/react';

const STATUS_LABEL = { green: 'Complete', red: 'Incomplete', yellow: 'Needs a check', grey: 'Empty' };
const CORE_SCALE = 1.4;
const RING_X = 56;
const RING_Y = 66;
const VIEWPORT_MARGIN = 8;
const PILL_HEIGHT = 34;
const PILL_GAP = 6;
const PUSH_STEP = 4;
const MAX_PUSHES = 40;
const CHAR_WIDTH = 8.8;
const SPRING = { type: 'spring', stiffness: 460, damping: 32, mass: 0.8 };
const SHRINK = { duration: 0.14, ease: 'easeIn' };

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function checkReasons(param) {
    let missing = 0;
    let yesWithFewExamples = 0;
    let fakeExamples = 0;
    for (const question of param.questions || []) {
        const answer = question.answer;
        if (!answer) continue;
        const examples = answer.examples || [];
        if (answer.response_text === 'missing') missing += 1;
        if (answer.response_text === 'yes' && examples.filter((ex) => (ex.textarea || '').trim()).length < 2) yesWithFewExamples += 1;
        fakeExamples += examples.filter((ex) => ex.is_test).length;
    }
    const reasons = [];
    if (missing) reasons.push({ key: 'missing', label: plural(missing, 'MISSING answer') });
    if (yesWithFewExamples) reasons.push({ key: 'few-examples', label: `${yesWithFewExamples} YES with < 2 examples` });
    if (fakeExamples) reasons.push({ key: 'fake', label: plural(fakeExamples, 'fake example') });
    return reasons;
}

function buildItems(param) {
    const { answered = 0, total = 0 } = param.stats || {};
    const reasons = param.color === 'yellow' ? checkReasons(param) : [];
    const explainedByBadges = reasons.length > 0 || (param.color === 'yellow' && param.needs_review);
    const items = explainedByBadges ? [] : [{ key: 'status', label: STATUS_LABEL[param.color] || 'Empty', dot: true }];
    items.push(...reasons.map((reason) => ({ ...reason, dot: true })));
    items.push({ key: 'progress', label: `${answered}/${total} answered` });
    if (param.answer_conflict) items.push({ key: 'conflict', label: 'Answer conflict', icon: '!', iconClass: 'is-conflict' });
    if (param.needs_review) items.push({ key: 'review', label: 'Question modified', icon: '✎', iconClass: 'is-review' });
    if (param.internal_variation) items.push({ key: 'variation', label: 'Internal variation', icon: '≈', iconClass: 'is-variation' });
    return items;
}

function pillBox(x, y, width, side) {
    const left = x - (side === 'start' ? 0 : side === 'end' ? width : width / 2);
    return { left, right: left + width, top: y - PILL_HEIGHT / 2, bottom: y + PILL_HEIGHT / 2 };
}

function boxesOverlap(a, b) {
    return a.left < b.right + PILL_GAP && b.left < a.right + PILL_GAP
        && a.top < b.bottom + PILL_GAP && b.top < a.bottom + PILL_GAP;
}

function touchesCore(box, coreRadius) {
    const nearestX = Math.max(box.left, Math.min(0, box.right));
    const nearestY = Math.max(box.top, Math.min(0, box.bottom));
    return Math.hypot(nearestX, nearestY) < coreRadius + PILL_GAP;
}

function placeItems(items, coreRadius) {
    const placed = [];
    for (const [i, item] of items.entries()) {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / items.length;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        let side = 'center';
        if (cos > 0.3) side = 'start';
        else if (cos < -0.3) side = 'end';

        const width = item.label.length * CHAR_WIDTH + (item.dot || item.icon ? 52 : 28);
        const pushX = side === 'center' ? 0 : cos * PUSH_STEP;
        const pushY = side === 'center' ? Math.sign(sin) * PUSH_STEP : sin * PUSH_STEP;
        let x = side === 'center' ? 0 : RING_X * cos;
        let y = RING_Y * sin;
        const isFree = () => {
            const box = pillBox(x, y, width, side);
            return !touchesCore(box, coreRadius) && !placed.some((p) => boxesOverlap(p.box, box));
        };
        for (let push = 0; push < MAX_PUSHES && !isFree(); push += 1) {
            x += pushX;
            y += pushY;
        }
        placed.push({ ...item, x, y, side, box: pillBox(x, y, width, side) });
    }
    return placed;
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

function Radial({ square, param }) {
    const { cx, cy, w, h, look } = square;
    const coreRadius = (Math.max(w, h) * CORE_SCALE) / 2;
    const items = placeItems(buildItems(param), coreRadius);
    const { dx, dy } = shiftIntoViewport(items, cx, cy, coreRadius);
    const atSquare = { x: -dx, y: -dy };

    return (
        <div className="param-radial" style={{ left: cx + dx, top: cy + dy }} aria-hidden="true">
            <Animated.div
                className="param-radial__core"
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
                    animate={{ x: item.x, y: item.y, scale: 1, opacity: 1, transition: { ...SPRING, delay: 0.035 * i } }}
                    exit={{ ...atSquare, scale: 0.4, opacity: 0, transition: SHRINK }}
                >
                    <span className="param-radial__pill" style={{ transform: `translate(${ANCHOR_SHIFT[item.side]}, -50%)` }}>
                        {item.dot && (
                            <span
                                className="param-radial__dot"
                                style={{ background: look.background, borderColor: look.borderColor }}
                            />
                        )}
                        {item.icon && <span className={`param-radial__icon ${item.iconClass}`}>{item.icon}</span>}
                        {item.label}
                    </span>
                </Animated.div>
            ))}
        </div>
    );
}

export default function ParamRadial({ square, param }) {
    return createPortal(
        <LazyMotion features={domAnimation}>
            <MotionConfig reducedMotion="user">
                <AnimatePresence>
                    {square && param && <Radial key={square.key} square={square} param={param} />}
                </AnimatePresence>
            </MotionConfig>
        </LazyMotion>,
        document.body
    );
}
