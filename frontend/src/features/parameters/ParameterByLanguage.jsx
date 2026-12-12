import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import { fetchCached, freshCached, prefetchCached } from '../../utils/pageCache';
import FavoriteNav, { FavoriteFlash } from '../../components/FavoriteNav';
import { PARAMETER_FAVORITES, favoriteNeighbors, useFavorites } from '../../utils/favorites';
import { MenuButton, DropdownItem } from '../../components/ActionsMenu';
import { downloadParameterPdf, downloadParameterDataXlsx } from './parameterDownloads';
import { useAuth } from '../../context/AuthContext';
import ParameterBlock from '../compilation/ParameterBlock';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';
import usePersistentState from '../../utils/usePersistentState';
import { searchMatchesOrIdList, compareText, ID_LIST_SEARCH_TITLE } from '../../utils/search';
import { readExampleClipboard, clearExampleClipboard } from '../../utils/exampleClipboard';
import ParamBadges from '../../components/ParamBadges';
import WizardLegend from '../../components/WizardLegend';
import { blockNotices, noticesAriaText, COLOR_CLASS } from '../../components/notices';
import SquarePopover from '../compilation/SquarePopover';
import useSquarePopover from '../compilation/useSquarePopover';
import { quickScrollTo } from '../../utils/quickScroll';
import WhereBox from '../compilation/WhereBox';
import { useReadingQuestion, useStickyHeadHeight } from '../compilation/useStickyHead';

// un parametro, un quadratino per lingua

const STATUS_LABELS = {
    draft: 'Draft',
    submitted: 'Under review',
    validated: 'Validated',
};

const INITIAL_FILTERS = {
    top_family: '',
    family: '',
    status: '',
    completion: '',
};

export default function ParameterByLanguage() {
    const { id: paramId } = useParams();
    const { user, isAdmin } = useAuth();
    const navigate = useNavigate();

    const [meta, setMeta] = useState(null);
    const [languages, setLanguages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [switching, setSwitching] = useState(false);
    const [error, setError] = useState('');
    const [favorites, setFavorites] = useFavorites(PARAMETER_FAVORITES);
    const [slide, setSlide] = useState(null);
    const latestIdRef = useRef(paramId);
    const latestBlockRef = useRef(null);

    const [search, setSearch] = usePersistentState('paramByLang:search', '');
    const [filters, setFilters] = usePersistentState('paramByLang:filters', INITIAL_FILTERS);

    const [selectedId, setSelectedId] = useState(null);
    const [block, setBlock] = useState(null);
    const [blockLoading, setBlockLoading] = useState(false);
    const [blockError, setBlockError] = useState('');

    const [adminNoteDirty, setAdminNoteDirty] = useState(false);
    const [blockDirty, setBlockDirty] = useState(false);
    const anyDirty = adminNoteDirty || blockDirty;
    const [focusRequest, setFocusRequest] = useState(null);
    const popover = useSquarePopover();

    useUnsavedChangesGuard(
        anyDirty,
        'You have unsaved changes for this language. If you leave now they will be lost. Continue?'
    );

    const showSummary = (data) => {
        setMeta(data.parameter);
        setLanguages(data.languages || []);
        setError('');
    };

    const fetchSummary = async () => {
        const data = await fetchCached(user?.id, summaryUrl(paramId));
        showSummary(data);
        return data;
    };

    const loadParameter = async (id) => {
        const cached = freshCached(user?.id, summaryUrl(id));
        if (cached) {
            showSummary(cached);
            setLoading(false);
            setSwitching(false);
            return;
        }
        setSwitching(true);
        try {
            const data = await fetchCached(user?.id, summaryUrl(id));
            if (id !== latestIdRef.current) return;
            showSummary(data);
        } catch (err) {
            if (id !== latestIdRef.current) return;
            console.error(err);
            setError('Could not load the parameter data.');
        } finally {
            if (id === latestIdRef.current) {
                setLoading(false);
                setSwitching(false);
            }
        }
    };

    const neighbors = meta ? favoriteNeighbors(favorites, meta) : null;
    const prevId = neighbors?.prev.id;
    const nextId = neighbors?.next.id;
    useEffect(() => {
        if (!meta || switching) return;
        if (prevId) prefetchCached(user?.id, summaryUrl(prevId));
        if (nextId && nextId !== prevId) prefetchCached(user?.id, summaryUrl(nextId));
    }, [meta, switching, prevId, nextId, user?.id]);

    const goToParameter = useCallback((target, direction) => {
        setSlide({ to: target.id, direction });
        navigate(`/parameters/${target.id}/data`, { state: { keepScroll: true } });
    }, [navigate]);

    const total = meta?.total_questions ?? 0;

    const squareState = (lang) => COLOR_CLASS[lang.color] || 'is-empty';

    const completionOf = (lang) => {
        if (lang.with_response === 0) return 'empty';
        if (total > 0 && lang.answered >= total) return 'complete';
        return 'partial';
    };

    const topFamilyOptions = useMemo(
        () => [...new Set(languages.map(lang => lang.top_level_family).filter(Boolean))].sort(compareText),
        [languages]
    );
    const familyOptions = useMemo(() => {
        const candidates = filters.top_family
            ? languages.filter(lang => lang.top_level_family === filters.top_family)
            : languages;
        return [...new Set(candidates.map(lang => lang.family).filter(Boolean))].sort(compareText);
    }, [languages, filters.top_family]);

    const handleFilter = (e) => {
        const { name, value } = e.target;
        setFilters(prev => {
            const next = { ...prev, [name]: value };
            if (name === 'top_family' && value && prev.family) {
                const stillValid = languages.some(
                    lang => lang.top_level_family === value && lang.family === prev.family
                );
                if (!stillValid) next.family = '';
            }
            return next;
        });
    };

    const resetFilters = () => setFilters(INITIAL_FILTERS);

    const filteredLanguages = useMemo(() => {
        return languages.filter(lang => {
            if (filters.top_family && lang.top_level_family !== filters.top_family) return false;
            if (filters.family && lang.family !== filters.family) return false;
            if (filters.status in STATUS_LABELS && lang.status !== filters.status) return false;
            // un vecchio filtro "unsure" rimasto salvato nella sessione viene ignorato
            if (['empty', 'partial', 'complete'].includes(filters.completion)
                && completionOf(lang) !== filters.completion) return false;
            return searchMatchesOrIdList(lang, search, ['id', 'name_full']);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [languages, filters, search, total]);

    const latestFilteredRef = useRef(filteredLanguages);
    useEffect(() => { latestFilteredRef.current = filteredLanguages; }, [filteredLanguages]);

    useEffect(() => {
        if (!selectedId) return;
        const clipboard = readExampleClipboard();
        if (clipboard && clipboard.langId !== selectedId) clearExampleClipboard();
    }, [selectedId]);

    const mainRef = useRef(null);
    const stickyRef = useRef(null);
    useStickyHeadHeight(mainRef, stickyRef, loading ? null : meta?.id);
    const [whereQuestionId] = useReadingQuestion(mainRef, stickyRef, block);

    const blockTopRef = useRef(null);
    const skipInitialScrollRef = useRef(true);
    const skipNextTopScrollRef = useRef(false);
    useEffect(() => {
        if (skipInitialScrollRef.current) { skipInitialScrollRef.current = false; return; }
        if (skipNextTopScrollRef.current) { skipNextTopScrollRef.current = false; return; }
        if (selectedId && blockTopRef.current) {
            quickScrollTo(blockTopRef.current);
        }
    }, [selectedId]);

    const activeFilterCount =
        (filters.top_family ? 1 : 0) +
        (filters.family ? 1 : 0) +
        (filters.status ? 1 : 0) +
        (filters.completion ? 1 : 0);

    const confirmDiscard = () => {
        if (!anyDirty) return true;
        return window.confirm(
            'You have unsaved changes for this language. Switching will discard them. Continue?'
        );
    };

    const loadBlock = async (langId) => {
        const requested = `${langId}:${paramId}`;
        latestBlockRef.current = requested;
        setBlock(null);
        setBlockError('');
        setBlockLoading(true);
        setAdminNoteDirty(false);
        setBlockDirty(false);
        try {
            const res = await api.get(`/api/languages/${langId}/parameters/${paramId}/block`);
            if (latestBlockRef.current === requested) setBlock(res.data);
        } catch (err) {
            console.error(err);
            if (latestBlockRef.current === requested) setBlockError('Could not load this language. Try again.');
        } finally {
            if (latestBlockRef.current === requested) setBlockLoading(false);
        }
    };

    useEffect(() => {
        latestIdRef.current = paramId;
        loadParameter(paramId);
        if (selectedId) loadBlock(selectedId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paramId]);

    const selectLanguage = (langId) => {
        if (langId === selectedId) return;
        if (!confirmDiscard()) return;
        setFocusRequest(null);
        setSelectedId(langId);
        loadBlock(langId);
    };

    const goToIssue = (langId, questionId) => {
        popover.hideNow();
        if (langId !== selectedId) {
            if (!confirmDiscard()) return;
            skipNextTopScrollRef.current = !!questionId;
            setSelectedId(langId);
            loadBlock(langId);
        }
        setFocusRequest(questionId ? { questionId } : null);
    };

    // dopo il save passa alla lingua successiva
    const handleSaved = async () => {
        const list = latestFilteredRef.current;
        const idx = list.findIndex(lang => lang.id === selectedId);
        const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
        setAdminNoteDirty(false);
        setBlockDirty(false);
        try {
            await fetchSummary();
        } catch (err) {
            console.error(err);
        }
        if (next) {
            setFocusRequest(null);
            setSelectedId(next.id);
            loadBlock(next.id);
        }
    };

    const exportWith = (download) => download(paramId).catch(() => alert('Error during export.'));

    const handleReload = () => {
        setFocusRequest(null);
        fetchSummary().catch(err => console.error(err));
        loadBlock(selectedId);
    };

    if (loading) {
        return <div className="container" style={{ marginTop: 'var(--form-page-top, 2rem)' }}>Loading...</div>;
    }
    if (error) {
        return <div className="container alert alert-error" style={{ marginTop: 'var(--form-page-top, 2rem)' }}>{error}</div>;
    }

    const selectedLang = block?.language
        || languages.find(lang => lang.id === selectedId)
        || null;

    const longestIdChars = languages.reduce((longest, lang) => Math.max(longest, lang.id.length), 3);
    const hoveredLang = popover.target && languages.find((lang) => lang.id === popover.target.key);
    const popoverLanguage = hoveredLang && {
        ...hoveredLang,
        stats: { answered: hoveredLang.answered, total },
    };

    return (
        <main ref={mainRef} className="container" style={{ marginTop: 'var(--form-page-top, 2rem)', paddingBottom: '8rem' }}>
            <FavoriteFlash
                kind={PARAMETER_FAVORITES}
                current={meta}
                slide={slide}
                onDone={() => setSlide(null)}
                where={selectedLang && {
                    color: languages.find((lang) => lang.id === selectedLang.id)?.color,
                    label: selectedLang.name_full,
                }}
            />
            <div className={`fav-switch${switching ? ' is-switching' : ''}`}>
            <div
                key={meta.id}
                className={`fav-switch__body${slide?.to === meta.id ? ` is-from-${slide.direction}` : ''}`}
            >
            <div ref={stickyRef} className="card sticky-head">
                <div className="sticky-head__row">
                    <FavoriteNav
                        kind={PARAMETER_FAVORITES}
                        current={meta}
                        favorites={favorites}
                        setFavorites={setFavorites}
                        neighbors={neighbors}
                        onGo={goToParameter}
                    />
                    {selectedLang ? (
                        <WhereBox
                            color={languages.find((lang) => lang.id === selectedLang.id)?.color}
                            label={selectedLang.name_full}
                            wide
                            title={`${selectedLang.id} — ${selectedLang.name_full}`}
                            questionId={whereQuestionId}
                        />
                    ) : <span />}
                    <div className="sticky-head__actions">
                        {isAdmin && (
                            <>
                                <Link to={`/admin/parameters/${paramId}/edit`} className="btn">Edit</Link>
                                <MenuButton label="Export">
                                    <DropdownItem onClick={() => exportWith(downloadParameterPdf)}>Download PDF</DropdownItem>
                                    <DropdownItem onClick={() => exportWith(downloadParameterDataXlsx)}>Download Data (.xlsx)</DropdownItem>
                                </MenuButton>
                            </>
                        )}
                    </div>
                </div>
            </div>

            <div className="card" style={{ marginTop: 0, marginBottom: '1rem', padding: 'var(--ld-header-pad, 1.5rem 2rem)' }}>
                <p style={{ margin: 0, fontWeight: 'var(--fw-semibold)' }}>{meta.name}</p>
                {meta.short_description && (
                    <p className="muted" style={{ margin: '0.4rem 0 0', maxWidth: '70ch', whiteSpace: 'pre-wrap' }}>
                        {meta.short_description}
                    </p>
                )}
                {!meta.is_active && (
                    <p className="muted" style={{ marginTop: '0.4rem' }}>
                        <span className="status bad">parameter disabled</span>
                    </p>
                )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search language by id or name…"
                    aria-label="Search language"
                    title={ID_LIST_SEARCH_TITLE}
                    style={{ flex: '0 1 260px', padding: 'var(--form-input-pad, 0.5rem)' }}
                />
                <MenuButton label={`Filters${activeFilterCount ? ` (${activeFilterCount})` : ''}`}>
                    <div className="filters-panel">
                        <FilterField label="Top family">
                            <select name="top_family" value={filters.top_family} onChange={handleFilter} style={inputStyle}>
                                <option value="">All</option>
                                {topFamilyOptions.map(topFamily => <option key={topFamily} value={topFamily}>{topFamily}</option>)}
                            </select>
                        </FilterField>
                        <FilterField label="Subfamily">
                            <select name="family" value={filters.family} onChange={handleFilter} style={inputStyle}>
                                <option value="">All</option>
                                {familyOptions.map(family => <option key={family} value={family}>{family}</option>)}
                            </select>
                        </FilterField>
                        <FilterField label="Status">
                            <select name="status" value={filters.status} onChange={handleFilter} style={inputStyle}>
                                <option value="">All</option>
                                {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </FilterField>
                        <FilterField label="Data">
                            <select name="completion" value={filters.completion} onChange={handleFilter} style={inputStyle}>
                                <option value="">All</option>
                                <option value="empty">Empty</option>
                                <option value="partial">Partial</option>
                                <option value="complete">Complete</option>
                            </select>
                        </FilterField>
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button type="button" onClick={resetFilters} className="btn">Reset filters</button>
                        </div>
                    </div>
                </MenuButton>
                <div style={{ marginLeft: 'auto' }}>
                    <WizardLegend />
                </div>
            </div>

            {filteredLanguages.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                    No language matches the current filters.
                </div>
            ) : (
                <div
                    className="param-nav param-nav--wide"
                    style={{ '--longest-id-chars': longestIdChars }}
                >
                    {filteredLanguages.map((lang) => (
                        <button
                            key={lang.id}
                            type="button"
                            onClick={() => selectLanguage(lang.id)}
                            className={`param-btn ${squareState(lang)}${lang.id === selectedId ? ' is-active' : ''}`}
                            aria-label={`${lang.id} (${lang.name_full}) · ${STATUS_LABELS[lang.status] || lang.status} · ${lang.answered}/${total} answered${noticesAriaText(lang.notices, ' · ')}`}
                            {...popover.triggerProps(lang.id)}
                        >
                            {lang.id}
                            <ParamBadges notices={lang.notices} />
                        </button>
                    ))}
                </div>
            )}
            <SquarePopover popover={popover} param={popoverLanguage} kind="language" onPick={goToIssue} />

            <div ref={blockTopRef} style={{ scrollMarginTop: 'calc(var(--ld-sticky-h, 0px) + 1rem)' }}>
                {!selectedId && filteredLanguages.length > 0 && (
                    <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                        Select a language above to view and edit this parameter for it.
                    </div>
                )}

                {selectedId && (
                    <>
                        {selectedLang && (
                            <h3 style={{ margin: '0 0 0.6rem' }}>
                                {selectedLang.id} <span className="muted" style={{ fontWeight: 'var(--fw-regular)' }}>— {selectedLang.name_full}</span>
                            </h3>
                        )}
                        {blockLoading && <div className="card muted" style={{ padding: '1.5rem' }}>Loading block…</div>}
                        {blockError && <div className="alert alert-error">{blockError}</div>}
                        {!blockLoading && !blockError && block && (
                            <ParameterBlock
                                key={`${selectedId}-${block.parameter.id}`}
                                parameter={block.parameter}
                                notices={blockNotices(languages.find((lang) => lang.id === selectedId))}
                                focusRequest={focusRequest}
                                langId={selectedId}
                                isAdmin={isAdmin}
                                onAdminNoteDirtyChange={setAdminNoteDirty}
                                onBlockDirtyChange={setBlockDirty}
                                onSaved={handleSaved}
                                onReload={handleReload}
                            />
                        )}
                    </>
                )}
            </div>
            </div>
            </div>
        </main>
    );
}

const summaryUrl = (paramId) => `/api/admin/parameters/${paramId}/by-language`;

const inputStyle = { width: '100%', padding: 'var(--filter-card-input-pad, 0.45rem)', fontSize: 'var(--fs-md)' };

function FilterField({ label, children }) {
    return (
        <div>
            <label style={{ display: 'block', fontSize: 'var(--fs-sm)', fontWeight: 'var(--fw-bold)', marginBottom: '0.25rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 'var(--ls-caps)' }}>
                {label}
            </label>
            {children}
        </div>
    );
}
