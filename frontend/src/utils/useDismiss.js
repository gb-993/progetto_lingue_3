import { useEffect, useRef } from 'react';

export default function useDismiss(open, rootRef, onDismiss) {
    const onDismissRef = useRef(onDismiss);
    useEffect(() => { onDismissRef.current = onDismiss; });

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) onDismissRef.current(); };
        const onKey = (e) => { if (e.key === 'Escape') onDismissRef.current(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, rootRef]);
}
