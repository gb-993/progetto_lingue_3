import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../api';

// chi altro sta modificando la stessa pagina, e in quale sezione

// devono restare sotto il TTL del backend (presence.py)
const ALONE_MS = 15000;
const TOGETHER_MS = 3000;
const SECTION_CHANGE_DELAY_MS = 300;
const TYPING_SEND_GAP_MS = 2000;

const TEXT_FIELDS = 'textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), [contenteditable=true]';

export default function usePresence(entityType, entityId, enabled = true) {
    const [state, setState] = useState({ others: 0, people: [], sections: [] });
    const rootRef = useRef(null);

    useEffect(() => {
        if (!enabled || !entityType || !entityId) {
            return undefined;
        }
        let cancelled = false;
        let timer = null;
        let requestSeq = 0;
        let section = null;
        let othersNow = 0;
        let lastTypingSentAt = 0;

        const send = async (typing = false) => {
            clearTimeout(timer);
            const mySeq = ++requestSeq;
            try {
                const res = await api.post('/api/presence/heartbeat', {
                    entity_type: entityType, entity_id: entityId, section, typing,
                });
                if (cancelled || mySeq !== requestSeq) return;
                othersNow = res.data?.others || 0;
                setState({ others: othersNow, people: res.data?.people || [], sections: res.data?.sections || [] });
            } catch {
                if (cancelled || mySeq !== requestSeq) return;
            }
            timer = setTimeout(() => send(), othersNow > 0 ? TOGETHER_MS : ALONE_MS);
        };

        const sectionOf = (target) => {
            if (!(target instanceof Element) || !rootRef.current) return undefined;
            if (target.closest('[data-presence-root]') !== rootRef.current) return undefined;
            return target.closest('[data-presence-section]')?.dataset.presenceSection
                || target.getAttribute('name')
                || undefined;
        };

        const moveTo = (next) => {
            section = next;
            requestSeq++;
            clearTimeout(timer);
            timer = setTimeout(() => send(), SECTION_CHANGE_DELAY_MS);
        };

        const handleSectionEvent = (event) => {
            const next = sectionOf(event.target);
            if (next && next !== section) moveTo(next);
        };

        const handleInput = (event) => {
            const next = sectionOf(event.target);
            if (!next || !event.target.matches(TEXT_FIELDS)) return;
            const now = Date.now();
            if (othersNow > 0 && now - lastTypingSentAt >= TYPING_SEND_GAP_MS) {
                section = next;
                lastTypingSentAt = now;
                send(true);
            } else if (next !== section) {
                moveTo(next);
            }
        };

        document.addEventListener('focusin', handleSectionEvent);
        document.addEventListener('pointerdown', handleSectionEvent);
        document.addEventListener('input', handleInput);
        send();

        return () => {
            cancelled = true;
            clearTimeout(timer);
            document.removeEventListener('focusin', handleSectionEvent);
            document.removeEventListener('pointerdown', handleSectionEvent);
            document.removeEventListener('input', handleInput);
            api.post('/api/presence/leave', { entity_type: entityType, entity_id: entityId }).catch(() => {});
            setState({ others: 0, people: [], sections: [] });
        };
    }, [entityType, entityId, enabled]);

    const at = useCallback(
        (sectionName) => state.sections.find(entry => entry.section === sectionName),
        [state.sections],
    );

    return {
        others: state.others,
        people: state.people,
        at,
        rootProps: { ref: rootRef, 'data-presence-root': '' },
    };
}

const SITE_ONLINE_MS = 30000;

export function useSiteOnline(enabled) {
    useEffect(() => {
        if (!enabled) return undefined;
        const send = () => { api.post('/api/presence/online').catch(() => {}); };
        const sendWhenVisible = () => { if (document.visibilityState === 'visible') send(); };
        send();
        const timer = setInterval(send, SITE_ONLINE_MS);
        document.addEventListener('visibilitychange', sendWhenVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', sendWhenVisible);
        };
    }, [enabled]);
}
