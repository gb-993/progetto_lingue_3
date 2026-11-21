import { useState, useRef, useEffect, useCallback } from 'react';

const OPEN_DELAY_MS = 300;
const SWITCH_DELAY_MS = 120;
const CLOSE_DELAY_MS = 180;

function readSquare(key, el) {
    return {
        key,
        el,
        rect: el.getBoundingClientRect(),
        dotColor: getComputedStyle(el).backgroundColor,
    };
}

export default function useSquarePopover() {
    const [target, setTarget] = useState(null);
    const timer = useRef(null);
    const panelRef = useRef(null);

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

    const triggerProps = (key) => ({
        onPointerEnter: (e) => { if (e.pointerType !== 'touch') show(key, e.currentTarget); },
        onPointerLeave: (e) => { if (e.pointerType !== 'touch') hide(); },
        onFocus: (e) => { if (e.currentTarget.matches(':focus-visible')) show(key, e.currentTarget, true); },
        onBlur: hide,
        onKeyDown: (e) => {
            if (e.key === 'Escape') hideNow();
            if (e.key === 'ArrowDown' && panelRef.current) {
                e.preventDefault();
                panelRef.current.querySelector('button')?.focus();
            }
        },
    });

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

    return { target, panelRef, triggerProps, hide, keep: clearTimer, hideNow };
}
