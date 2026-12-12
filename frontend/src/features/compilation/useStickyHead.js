import { useEffect, useRef, useState } from 'react';

export function useStickyHeadHeight(mainRef, stickyRef, headKey) {
    useEffect(() => {
        const main = mainRef.current;
        const head = stickyRef.current;
        if (!main || !head) return undefined;
        const observer = new ResizeObserver(() => main.style.setProperty('--ld-sticky-h', `${head.offsetHeight}px`));
        observer.observe(head);
        return () => observer.disconnect();
    }, [mainRef, stickyRef, headKey]);
}

export function useReadingQuestion(mainRef, stickyRef, content) {
    const [questionId, setQuestionId] = useState(null);
    const questionRef = useRef(null);
    useEffect(() => {
        let frame = 0;
        const update = () => {
            frame = 0;
            const card = questionCardAtReadingLine(mainRef.current, stickyRef.current);
            const id = card ? card.dataset.presenceSection : null;
            questionRef.current = id;
            setQuestionId(id);
        };
        const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
        frame = requestAnimationFrame(update);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', onScroll);
            if (frame) cancelAnimationFrame(frame);
        };
    }, [mainRef, stickyRef, content]);
    return [questionId, questionRef];
}

export function questionCard(root, questionId) {
    return root?.querySelector(`.question-row[data-presence-section="${CSS.escape(questionId)}"]`) || null;
}

function questionCardAtReadingLine(root, stickyHead) {
    const cards = root ? [...root.querySelectorAll('.question-row[data-presence-section]')] : [];
    const headBottom = stickyHead ? stickyHead.getBoundingClientRect().bottom : 0;
    const line = headBottom + (window.innerHeight - headBottom) * 0.3;
    let current = null;
    cards.forEach((card) => { if (card.getBoundingClientRect().top <= line) current = card; });
    return current;
}
