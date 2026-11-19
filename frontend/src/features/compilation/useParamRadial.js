import { useState, useRef, useEffect, useCallback } from 'react';

const OPEN_DELAY_MS = 70;
const SWITCH_DELAY_MS = 120;
const CLOSE_DELAY_MS = 180;

function readSquare(key, el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
        key,
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
        h: r.height,
        look: {
            background: cs.backgroundColor,
            color: cs.color,
            borderStyle: 'solid',
            borderWidth: cs.borderTopWidth,
            borderColor: cs.borderTopColor,
            borderBottomWidth: cs.borderBottomWidth,
            borderBottomColor: cs.borderBottomColor,
            fontSize: cs.fontSize,
        },
    };
}

export default function useParamRadial() {
    const [target, setTarget] = useState(null);
    const timer = useRef(null);

    const clearTimer = useCallback(() => clearTimeout(timer.current), []);
    const hideNow = useCallback(() => { clearTimer(); setTarget(null); }, [clearTimer]);

    const show = (key, el, immediate = false) => {
        clearTimer();
        if (target?.key === key) return;
        if (immediate) { setTarget(readSquare(key, el)); return; }
        timer.current = setTimeout(() => setTarget(readSquare(key, el)), target ? SWITCH_DELAY_MS : OPEN_DELAY_MS);
    };

    const hide = () => {
        clearTimer();
        timer.current = setTimeout(() => setTarget(null), CLOSE_DELAY_MS);
    };

    useEffect(() => clearTimer, [clearTimer]);

    useEffect(() => {
        if (!target) return;
        window.addEventListener('scroll', hideNow, { capture: true, passive: true });
        window.addEventListener('resize', hideNow);
        return () => {
            window.removeEventListener('scroll', hideNow, { capture: true });
            window.removeEventListener('resize', hideNow);
        };
    }, [target, hideNow]);

    return { target, show, hide, keep: clearTimer, hideNow };
}
