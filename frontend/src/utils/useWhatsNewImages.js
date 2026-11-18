import { useEffect, useState } from 'react';
import api from '../api';

const NO_URLS = {};

export default function useWhatsNewImages(imageIds) {
    const idsKey = [...new Set(imageIds)].sort((a, b) => a - b).join(',');
    const [loaded, setLoaded] = useState({ key: '', urls: NO_URLS });

    useEffect(() => {
        if (!idsKey) return undefined;
        let cancelled = false;
        const created = [];
        const ids = idsKey.split(',').map(Number);
        Promise.all(ids.map(id =>
            api.get(`/api/whats-new/images/${id}`, { responseType: 'blob' })
                .then(res => {
                    const url = URL.createObjectURL(res.data);
                    if (cancelled) {
                        URL.revokeObjectURL(url);
                        return [id, null];
                    }
                    created.push(url);
                    return [id, url];
                })
                .catch(() => [id, null])
        )).then(pairs => {
            if (!cancelled) setLoaded({ key: idsKey, urls: Object.fromEntries(pairs) });
        });
        return () => {
            cancelled = true;
            created.forEach(url => URL.revokeObjectURL(url));
        };
    }, [idsKey]);

    return loaded.key === idsKey ? loaded.urls : NO_URLS;
}
