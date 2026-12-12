import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import api, { getApiErrorMessage } from '../api';
import { compareText, searchMatches } from '../utils/search';
import { saveFavorites } from '../utils/favorites';
import useDismiss from '../utils/useDismiss';
import { COLOR_CLASS } from './notices';

export function FavoriteFlash({ kind, current, slide, onDone, where }) {
    if (slide?.to !== current.id) return null;
    return (
        <div key={current.id} className="fav-flash" role="status" aria-live="polite" onAnimationEnd={onDone}>
            {kind.label(current)}
            {where && (
                <span className="fav-flash__where">
                    <span className={`sq ${COLOR_CLASS[where.color] || 'is-empty'}`} />
                    {where.label}
                </span>
            )}
        </div>
    );
}

export function FavoriteStar({ isFavorite, onToggle, all = false }) {
    const what = all ? ' all' : '';
    const title = isFavorite ? `Remove${what} from favorites` : `Add${what} to favorites`;
    return (
        <button
            type="button"
            className={`star-toggle${isFavorite ? ' is-on' : ''}`}
            onClick={onToggle}
            aria-pressed={isFavorite}
            title={title}
        >
            <Star size={18} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
    );
}

export default function FavoriteNav({ kind, current, favorites, setFavorites, neighbors, onGo }) {
    const prev = neighbors?.prev;
    const next = neighbors?.next;
    useEffect(() => {
        if (!prev || !next) return undefined;
        const onKeyDown = (e) => {
            if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.repeat) return;
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const el = e.target;
            if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
            e.preventDefault();
            if (e.key === 'ArrowLeft') onGo(prev, 'prev');
            else onGo(next, 'next');
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [prev, next, onGo]);

    return (
        <div className="fav-nav">
            <SwitchButton kind={kind} target={prev} direction="prev" onGo={onGo} />
            <FavoritePicker
                kind={kind}
                current={current}
                favorites={favorites}
                setFavorites={setFavorites}
                onGo={(target) => onGo(target, compareText(target.id, current.id) < 0 ? 'prev' : 'next')}
            />
            <SwitchButton kind={kind} target={next} direction="next" onGo={onGo} />
        </div>
    );
}

function SwitchButton({ kind, target, direction, onGo }) {
    if (!target) return null;
    const Icon = direction === 'prev' ? ChevronLeft : ChevronRight;
    const label = `Ctrl + ${direction === 'prev' ? '←' : '→'} (${kind.title(target)})`;
    return (
        <button type="button" className="fav-nav__btn" onClick={() => onGo(target, direction)} title={label} aria-label={label}>
            <Icon size={18} />
        </button>
    );
}

function FavoritePicker({ kind, current, favorites, setFavorites, onGo }) {
    const [open, setOpen] = useState(false);
    const [allItems, setAllItems] = useState(null);
    const [search, setSearch] = useState('');
    const [error, setError] = useState('');
    const rootRef = useRef(null);
    const lastAddedRef = useRef(null);
    const favoriteIds = useMemo(() => new Set(favorites.map((item) => item.id)), [favorites]);
    const nameOf = (item) => item[kind.nameField];
    const [primary, secondary] = kind.nameFirst ? [nameOf, (item) => item.id] : [(item) => item.id, nameOf];

    useEffect(() => {
        if (!open || allItems) return;
        const sortKey = (item) => (kind.nameFirst ? item[kind.nameField] : item.id);
        api.get(kind.listUrl)
            .then((res) => setAllItems(
                res.data
                    .map((item) => ({ id: item.id, [kind.nameField]: item[kind.nameField] }))
                    .sort((a, b) => compareText(sortKey(a), sortKey(b)))
            ))
            .catch(() => setError(`Could not load the ${kind.plural}.`));
    }, [open, allItems, kind]);

    const close = () => {
        setOpen(false);
        setSearch('');
        setError('');
        const target = lastAddedRef.current;
        lastAddedRef.current = null;
        if (target && target.id !== current.id) onGo(target);
    };
    useDismiss(open, rootRef, close);

    const toggle = async (item) => {
        const wasFavorite = favoriteIds.has(item.id);
        if (!wasFavorite) lastAddedRef.current = item;
        else if (lastAddedRef.current?.id === item.id) lastAddedRef.current = null;
        setError('');
        try {
            await saveFavorites(kind, [item], wasFavorite, setFavorites);
        } catch (err) {
            if (lastAddedRef.current?.id === item.id) lastAddedRef.current = null;
            setError(getApiErrorMessage(err, 'Could not update the favorites.'));
        }
    };

    const visible = (allItems || []).filter((item) => searchMatches(item, search, ['id', kind.nameField]));

    return (
        <div ref={rootRef} className="fav-picker">
            <h1 style={{ margin: 0 }}>
                <button
                    type="button"
                    className="picker-trigger fav-picker__trigger"
                    onClick={() => (open ? close() : setOpen(true))}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    title={`Choose the ${kind.plural} to compare`}
                >
                    {kind.label(current)}
                    <span className="picker-caret" aria-hidden="true">{open ? '▴' : '▾'}</span>
                </button>
            </h1>
            {open && (
                <div className="picker-panel fav-picker__panel">
                    <div className="fav-picker__head">
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={`Search ${kind.noun} by id or name…`}
                            aria-label={`Search ${kind.noun}`}
                            autoFocus
                        />
                        <button type="button" className="btn btn--primary" onClick={close}>OK</button>
                    </div>
                    {error && <div className="muted" style={{ color: 'var(--bad)' }}>{error}</div>}
                    {!allItems && !error && <div className="muted">Loading {kind.plural}…</div>}
                    <div className="fav-picker__options" role="listbox" aria-multiselectable="true">
                        {visible.map((item) => {
                            const isFavorite = favoriteIds.has(item.id);
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isFavorite}
                                    className={`fav-picker__option${isFavorite ? ' is-favorite' : ''}${item.id === current.id ? ' is-current' : ''}`}
                                    onClick={() => toggle(item)}
                                    title={`${item.id} — ${nameOf(item)}`}
                                >
                                    <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} className="fav-picker__star" />
                                    <span className="fav-picker__label">{primary(item)} <span className="muted">{secondary(item)}</span></span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
