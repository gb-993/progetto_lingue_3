import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import WhatsNewCarousel from './WhatsNewCarousel';
import useWhatsNewImages from '../utils/useWhatsNewImages';

export default function WhatsNewModal() {
    const { user, requiredConsents, consentsLoaded } = useAuth();
    const legalPending = !!(requiredConsents && requiredConsents.length > 0);
    const { pathname } = useLocation();

    const [slides, setSlides] = useState([]);
    const [shouldShow, setShouldShow] = useState(false);
    const [version, setVersion] = useState(null);
    const ackedVersionRef = useRef(null);

    const canCheck = !!user && consentsLoaded && !legalPending;
    const isOpen = canCheck && shouldShow && slides.length > 0;
    const imageUrls = useWhatsNewImages(isOpen ? slides.map(s => s.image_id).filter(id => id != null) : []);

    const refresh = useCallback(() => {
        if (!canCheck) return;
        api.get('/api/whats-new')
            .then(res => {
                const v = res.data?.updated_at ?? null;
                setSlides(Array.isArray(res.data?.slides) ? res.data.slides : []);
                setVersion(v);
                const acked = ackedVersionRef.current !== null && ackedVersionRef.current === v;
                setShouldShow(!!res.data?.should_show && !acked);
            })
            .catch(() => { setSlides([]); setShouldShow(false); });
    }, [canCheck]);

    useEffect(() => {
        if (!canCheck) { setShouldShow(false); return; }
        refresh();
    }, [canCheck, pathname, refresh]);

    useEffect(() => {
        if (!canCheck) return;
        const onFocus = () => refresh();
        const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [canCheck, refresh]);

    if (!isOpen) return null;

    const handleClose = () => {
        ackedVersionRef.current = version;
        setShouldShow(false);
        api.post('/api/whats-new/seen').catch(() => {});
    };

    const carouselSlides = slides.map((s, k) => ({
        key: k,
        title: s.title,
        html: s.html,
        hasImage: s.image_id != null,
        imageUrl: s.image_id != null ? imageUrls[s.image_id] ?? null : null,
    }));

    return <WhatsNewCarousel key={version} slides={carouselSlides} onClose={handleClose} />;
}
