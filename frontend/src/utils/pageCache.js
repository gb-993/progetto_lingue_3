import api from '../api';

const MAX_AGE_MS = 2 * 60 * 1000;
const MAX_ENTRIES = 10;
const cache = new Map();

const cacheKey = (userId, url) => `${userId}:${url}`;

export async function fetchCached(userId, url) {
    const res = await api.get(url);
    const key = cacheKey(userId, url);
    cache.delete(key);
    cache.set(key, { data: res.data, at: Date.now() });
    if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
    return res.data;
}

export function freshCached(userId, url) {
    const entry = cache.get(cacheKey(userId, url));
    return entry && Date.now() - entry.at < MAX_AGE_MS ? entry.data : null;
}

export function prefetchCached(userId, url) {
    if (freshCached(userId, url)) return;
    fetchCached(userId, url).catch(() => {});
}
