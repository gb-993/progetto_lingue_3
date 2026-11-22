import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const openDrawers = [];

export default function Drawer({ open, onClose, children, ariaLabel = 'Edit panel' }) {
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

    useEffect(() => {
        if (!open) return;
        const self = {};
        openDrawers.push(self);
        const onKey = (e) => {
            if (e.key === 'Escape' && openDrawers[openDrawers.length - 1] === self) onCloseRef.current();
        };
        document.addEventListener('keydown', onKey);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            openDrawers.splice(openDrawers.indexOf(self), 1);
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prevOverflow;
        };
    }, [open]);

    if (!open) return null;

    return createPortal(
        <div className="drawer-root" role="dialog" aria-modal="true" aria-label={ariaLabel}>
            <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
            <div className="drawer-panel">
                <button
                    type="button"
                    className="drawer-close"
                    onClick={onClose}
                    aria-label="Close"
                    title="Close (Esc)"
                >
                    ×
                </button>
                <div className="drawer-body">
                    {children}
                </div>
            </div>
        </div>,
        document.body
    );
}
