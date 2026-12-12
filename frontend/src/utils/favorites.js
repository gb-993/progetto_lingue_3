import { useEffect, useMemo, useState } from 'react';
import api, { getApiErrorMessage } from '../api';
import { sortById } from './search';

export const LANGUAGE_FAVORITES = {
    noun: 'language',
    plural: 'languages',
    listUrl: '/api/admin/languages',
    favoritesUrl: '/api/me/favorite-languages',
    nameField: 'name_full',
    nameFirst: true,
    label: (item) => item.name_full,
    title: (item) => item.name_full,
};

export const PARAMETER_FAVORITES = {
    noun: 'parameter',
    plural: 'parameters',
    listUrl: '/api/me/parameters',
    favoritesUrl: '/api/me/favorite-parameters',
    nameField: 'name',
    nameFirst: false,
    label: (item) => item.id,
    title: (item) => `${item.id} — ${item.name}`,
};

export function useFavorites(kind) {
    const [favorites, setFavorites] = useState([]);
    useEffect(() => {
        api.get(kind.favoritesUrl)
            .then((res) => setFavorites(res.data))
            .catch(() => setFavorites([]));
    }, [kind]);
    return [favorites, setFavorites];
}

export async function saveFavorites(kind, items, wasFavorite, setFavorites) {
    if (items.length === 0) return;
    const entries = items.map((item) => ({ id: item.id, [kind.nameField]: item[kind.nameField] }));
    const ids = new Set(entries.map((entry) => entry.id));
    const add = (list) => sortById([...list.filter((other) => !ids.has(other.id)), ...entries]);
    const remove = (list) => list.filter((other) => !ids.has(other.id));
    setFavorites(wasFavorite ? remove : add);
    try {
        await api.patch(kind.favoritesUrl, { ids: [...ids], favorite: !wasFavorite });
    } catch (err) {
        setFavorites(wasFavorite ? add : remove);
        throw err;
    }
}

export function useFavoriteToggle(kind, onError) {
    const [favorites, setFavorites] = useFavorites(kind);
    const favoriteIds = useMemo(() => new Set(favorites.map((item) => item.id)), [favorites]);
    const save = (items, wasFavorite) => saveFavorites(kind, items, wasFavorite, setFavorites)
        .catch((err) => onError(getApiErrorMessage(err, 'Could not update the favorites.')));
    const allFavorite = (items) => items.length > 0 && items.every((item) => favoriteIds.has(item.id));
    return {
        favoriteIds,
        allFavorite,
        toggle: (item) => save([item], favoriteIds.has(item.id)),
        toggleAll: (items) => (allFavorite(items)
            ? save(items, true)
            : save(items.filter((item) => !favoriteIds.has(item.id)), false)),
    };
}

export function favoriteNeighbors(favorites, current) {
    const list = favorites.some((item) => item.id === current.id)
        ? favorites
        : sortById([...favorites, current]);
    if (list.length < 2) return null;
    const index = list.findIndex((item) => item.id === current.id);
    return {
        prev: list[(index - 1 + list.length) % list.length],
        next: list[(index + 1) % list.length],
    };
}
