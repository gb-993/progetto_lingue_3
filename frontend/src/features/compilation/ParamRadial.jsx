import { createPortal } from 'react-dom';
import { LazyMotion, domAnimation, m as Animated, AnimatePresence, MotionConfig } from 'motion/react';

const STATUS_LABEL = { green: 'Complete', red: 'Incomplete', yellow: 'Needs a check', grey: 'Empty' };
const CORE_SCALE = 1.4;
const RING_X = 48;
const RING_Y = 56;
const VIEWPORT_MARGIN = 8;
const PILL_HEIGHT = 24;
const SPRING = { type: 'spring', stiffness: 460, damping: 32, mass: 0.8 };
const SHRINK = { duration: 0.14, ease: 'easeIn' };

function buildItems(param) {
    const { answered = 0, total = 0 } = param.stats || {};
    const items = [
        { key: 'status', label: STATUS_LABEL[param.color] || 'Empty', dot: true },
        { key: 'progress', label: `${answered}/${total} answered` },
    ];
    if (param.answer_conflict) items.push({ key: 'conflict', label: 'Answer conflict', icon: '!', iconClass: 'is-conflict' });
    if (param.needs_review) items.push({ key: 'review', label: 'Question modified', icon: '✎', iconClass: 'is-review' });
    if (param.internal_variation) items.push({ key: 'variation', label: 'Internal variation', icon: '≈', iconClass: 'is-variation' });
    return items;
}

function placeItems(items, cx, cy) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return items.map((item, i) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / items.length;
        const cos = Math.cos(angle);
        let side = 'center';
        if (cos > 0.3) side = 'start';
        else if (cos < -0.3) side = 'end';

        const width = item.label.length * 6.5 + (item.dot || item.icon ? 36 : 20);
        let x = side === 'center' ? 0 : RING_X * cos;
        let y = RING_Y * Math.sin(angle);

        const left = cx + x - (side === 'start' ? 0 : side === 'end' ? width : width / 2);
        if (left < VIEWPORT_MARGIN) x += VIEWPORT_MARGIN - left;
        else if (left + width > vw - VIEWPORT_MARGIN) x -= left + width - (vw - VIEWPORT_MARGIN);

        const top = cy + y - PILL_HEIGHT / 2;
        if (top < VIEWPORT_MARGIN) y += VIEWPORT_MARGIN - top;
        else if (top + PILL_HEIGHT > vh - VIEWPORT_MARGIN) y -= top + PILL_HEIGHT - (vh - VIEWPORT_MARGIN);

        return { ...item, x, y, side };
    });
}

const ANCHOR_SHIFT = { start: '0%', center: '-50%', end: '-100%' };

function Radial({ square, param }) {
    const { cx, cy, w, h, look } = square;
    const items = placeItems(buildItems(param), cx, cy);

    return (
        <div className="param-radial" style={{ left: cx, top: cy }} aria-hidden="true">
            <Animated.div
                className="param-radial__core"
                style={{ ...look, left: -w / 2, top: -h / 2, width: w, height: h }}
                initial={{ scale: 1, borderRadius: 4, boxShadow: '0 0px 0px 0px rgba(15,23,42,0)' }}
                animate={{ scale: CORE_SCALE, borderRadius: Math.min(w, h) / 2, boxShadow: '0 8px 22px 0px rgba(15,23,42,0.32)' }}
                exit={{ scale: 1, borderRadius: 4, opacity: 0, boxShadow: '0 0px 0px 0px rgba(15,23,42,0)', transition: SHRINK }}
                transition={SPRING}
            >
                {param.id}
            </Animated.div>

            {items.map((item, i) => (
                <Animated.div
                    key={item.key}
                    className="param-radial__item"
                    initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
                    animate={{ x: item.x, y: item.y, scale: 1, opacity: 1, transition: { ...SPRING, delay: 0.035 * i } }}
                    exit={{ x: 0, y: 0, scale: 0.4, opacity: 0, transition: SHRINK }}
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
