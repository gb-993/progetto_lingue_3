import { useState, useEffect } from 'react';
import api from '../../api';

const PER_PAGE = 50;
const loadError = (err) => err.response?.data?.detail || 'Error loading the history.';

export default function useVersionFeed(params, { debounceMs = 0 } = {}) {
    const paramsKey = JSON.stringify(params);
    const [result, setResult] = useState({ key: null, items: [], total: 0, page: 1, error: '' });
    const [loadingMore, setLoadingMore] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            api.get('/api/admin/versions', { params: { ...JSON.parse(paramsKey), page: 1, per_page: PER_PAGE } })
                .then(res => {
                    if (!cancelled) setResult({ key: paramsKey, items: res.data.items || [], total: res.data.total || 0, page: 1, error: '' });
                })
                .catch(err => {
                    if (!cancelled) setResult({ key: paramsKey, items: [], total: 0, page: 1, error: loadError(err) });
                });
        }, debounceMs);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [paramsKey, debounceMs]);

    const loadMore = async () => {
        setLoadingMore(true);
        try {
            const res = await api.get('/api/admin/versions', { params: { ...params, page: result.page + 1, per_page: PER_PAGE } });
            setResult(prev => prev.key === paramsKey
                ? { ...prev, items: [...prev.items, ...(res.data.items || [])], page: prev.page + 1 }
                : prev);
        } catch (err) {
            setResult(prev => ({ ...prev, error: loadError(err) }));
        } finally {
            setLoadingMore(false);
        }
    };

    return {
        items: result.items,
        total: result.total,
        error: result.error,
        loading: result.key !== paramsKey || loadingMore,
        hasMore: result.items.length < result.total,
        loadMore,
    };
}
