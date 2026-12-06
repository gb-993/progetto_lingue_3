import { useEffect, useRef, useState } from 'react';
import { getApiErrorMessage } from '../api';

export default function ConfirmDialog({ config, onClose }) {
    const {
        title,
        message,
        fields = [],
        confirmLabel = 'Confirm',
        cancelLabel = 'Cancel',
        danger = false,
        confirmEnabled,
        onConfirm,
        onCancel,
    } = config;

    const [values, setValues] = useState(() =>
        Object.fromEntries(fields.map(f => [f.name, f.initial ?? '']))
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const overlayRef = useRef(null);

    const canConfirm = !busy && (confirmEnabled ? !!confirmEnabled(values) : true);

    useEffect(() => {
        if (fields.length === 0) overlayRef.current?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const submit = async () => {
        if (!canConfirm) return;
        setError('');
        try {
            const result = onConfirm ? onConfirm(values) : undefined;
            if (result && typeof result.then === 'function') {
                setBusy(true);
                await result;
            }
            onClose();
        } catch (err) {
            setError(getApiErrorMessage(err, 'Operation failed.'));
            setBusy(false);
        }
    };

    const cancel = () => {
        onCancel?.();
        onClose();
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape' && !busy) {
            e.stopPropagation();
            cancel();
        }
        if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
            e.preventDefault();
            submit();
        }
    };

    return (
        <div
            ref={overlayRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            onKeyDown={onKeyDown}
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0, 0, 0, 0.5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 9000,
                padding: '1rem',
            }}
        >
            <div
                className="card"
                style={{
                    background: 'var(--surface)',
                    color: 'var(--text)',
                    borderRadius: '8px',
                    maxWidth: '480px',
                    width: '100%',
                    maxHeight: '85vh',
                    overflowY: 'auto',
                    padding: '1.5rem',
                    boxShadow: 'var(--shadow)',
                }}
            >
                <h3 style={{ marginTop: 0, marginBottom: '0.6rem', color: danger ? 'var(--brand)' : undefined }}>
                    {title}
                </h3>

                {message && (
                    <div style={{ marginBottom: fields.length > 0 ? '0.9rem' : '1.2rem' }}>
                        {message}
                    </div>
                )}

                {fields.map((f, i) => (
                    <label key={f.name} style={{ display: 'block', marginBottom: '0.8rem' }}>
                        <span style={{
                            display: 'block', fontSize: 'var(--fs-sm)', fontWeight: 'var(--fw-bold)',
                            textTransform: 'uppercase', letterSpacing: 'var(--ls-caps)',
                            color: 'var(--text-muted)', marginBottom: '0.25rem',
                        }}>
                            {f.label}
                        </span>
                        <input
                            type="text"
                            value={values[f.name]}
                            placeholder={f.placeholder || ''}
                            autoFocus={f.autoFocus ?? i === 0}
                            disabled={busy}
                            onChange={(e) => setValues(prev => ({ ...prev, [f.name]: e.target.value }))}
                            style={{ width: '100%', padding: '0.5rem' }}
                        />
                    </label>
                ))}

                {error && (
                    <div className="alert alert-error" style={{ marginBottom: '0.8rem' }}>
                        {error}
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.4rem' }}>
                    <button type="button" className="btn" onClick={cancel} disabled={busy}>
                        {cancelLabel}
                    </button>
                    <button
                        type="button"
                        className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
                        onClick={submit}
                        disabled={!canConfirm}
                        style={danger ? { color: 'var(--brand)' } : undefined}
                    >
                        {busy ? 'Working…' : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
