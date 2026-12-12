const DURATION = 200;

const scrollParent = (element) => {
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node);
        if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
};

function animate(box, distance) {
    if (Math.abs(distance) < 1) return;
    const read = () => (box ? box.scrollTop : window.scrollY);
    const write = (top) => (box || window).scrollTo({ top, behavior: 'instant' });
    const start = read();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        write(start + distance);
        return;
    }
    const began = performance.now();
    const step = (now) => {
        const t = Math.min(1, (now - began) / DURATION);
        write(start + distance * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

export function quickScrollTo(element, block = 'start') {
    if (!element) return;
    const box = scrollParent(element);
    const view = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight, height: window.innerHeight };
    const rect = element.getBoundingClientRect();
    const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    let distance = rect.top - margin - view.top;
    if (block === 'center') {
        distance = rect.top + rect.height / 2 - (view.top + view.height / 2);
    } else if (block === 'nearest') {
        if (rect.top - margin >= view.top && rect.bottom <= view.bottom) return;
        if (rect.bottom > view.bottom && rect.height + margin <= view.height) distance = rect.bottom - view.bottom;
    }
    animate(box, distance);
}

export const quickScrollToTop = () => animate(null, -window.scrollY);
