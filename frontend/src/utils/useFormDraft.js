import { useEffect, useRef, useState } from 'react';

const DRAFT_VERSION = 2;
const sameValue = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** Bozza del form salvata nel browser. */
export default function useFormDraft({
    storageKey,
    formData,
    setFormData,
    fields,
    baseline = null,
    onStaleDraft,
    enabled = true,
    debounceMs = 400,
}) {
    const loadedKeyRef = useRef(null);
    const saveTimerRef = useRef(null);
    const loadEchoSkippedRef = useRef(false);
    const fieldsKey = fields.join('|');

    const [savedState, setSavedState] = useState({ key: null, ts: null });

    useEffect(() => {
        loadEchoSkippedRef.current = false;
    }, [storageKey]);

    useEffect(() => {
        if (!enabled || !storageKey) return;
        if (loadedKeyRef.current === storageKey) return;
        loadedKeyRef.current = storageKey;
        try {
            const raw = window.localStorage.getItem(storageKey);
            if (!raw) return;
            const draft = JSON.parse(raw);
            if (!draft || draft.version !== DRAFT_VERSION || !draft.fields || typeof draft.fields !== 'object') {
                window.localStorage.removeItem(storageKey);
                return;
            }
            setFormData(prev => {
                const next = { ...prev };
                fields.forEach(f => {
                    if (Object.prototype.hasOwnProperty.call(draft.fields, f)) {
                        next[f] = draft.fields[f];
                    }
                });
                return next;
            });
            if (draft.fingerprint && baseline?.fingerprint && draft.fingerprint !== baseline.fingerprint) {
                onStaleDraft?.();
            }
        } catch {
            // bozza corrotta: ignora
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storageKey, enabled]);

    useEffect(() => {
        if (!enabled || !storageKey) return;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            if (!loadEchoSkippedRef.current) {
                loadEchoSkippedRef.current = true;
                return;
            }
            try {
                const changed = {};
                fields.forEach(f => {
                    if (!baseline || !sameValue(formData[f], baseline[f])) {
                        changed[f] = formData[f];
                    }
                });
                if (Object.keys(changed).length === 0) {
                    window.localStorage.removeItem(storageKey);
                    setSavedState({ key: storageKey, ts: null });
                    return;
                }
                window.localStorage.setItem(storageKey, JSON.stringify({
                    version: DRAFT_VERSION, fields: changed, fingerprint: baseline?.fingerprint,
                }));
                setSavedState({ key: storageKey, ts: Date.now() });
            } catch {
                // storage pieno o disabilitato: ignora
            }
        }, debounceMs);
        return () => {
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storageKey, enabled, fieldsKey, baseline, ...fields.map(f => formData[f])]);

    const clearDraft = () => {
        if (!storageKey) return;
        try {
            window.localStorage.removeItem(storageKey);
            setSavedState({ key: storageKey, ts: null });
        } catch { /* ignora */ }
    };

    const lastSavedAt = savedState.key === storageKey ? savedState.ts : null;

    return { clearDraft, lastSavedAt };
}
