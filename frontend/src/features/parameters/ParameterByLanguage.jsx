import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import ParameterBlock from '../compilation/ParameterBlock';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';
import usePersistentState from '../../utils/usePersistentState';
import { searchMatches } from '../../utils/search';
import { readExampleClipboard, clearExampleClipboard } from '../../utils/exampleClipboard';
import ParamBadges from '../../components/ParamBadges';
import WizardLegend from '../../components/WizardLegend';
import { noticesAriaText, COLOR_CLASS } from '../../components/notices';
import ParamRadial from '../compilation/ParamRadial';
import useParamRadial from '../compilation/useParamRadial';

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

export default function ParameterByLanguage({ paramId: paramIdProp, embedded = false, onDirtyChange }) {
    const { id: routeParamId } = useParams();
    const paramId = paramIdProp || routeParamId;
    const { isAdmin } = useAuth();
    const pageClass = embedded ? '' : 'container';

    const [meta, setMeta] = useState(null);
    const [languages, setLanguages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [search, setSearch] = usePersistentState('paramByLang:search', '');
    const [filters, setFilters] = usePersistentState('paramByLang:filters', INITIAL_FILTERS);

    const [selectedId, setSelectedId] = useState(null);
    const [block, setBlock] = useState(null);
    const [blockLoading, setBlockLoading] = useState(false);
    const [blockError, setBlockError] = useState('');

    const [adminNoteDirty, setAdminNoteDirty] = useState(false);
    const [blockDirty, setBlockDirty] = useState(false);
    const anyDirty = adminNoteDirty || blockDirty;
    useEffect(() => { onDirtyChange?.(anyDirty); }, [anyDirty, onDirtyChange]);
    const [focusRequest, setFocusRequest] = useState(null);
    const radial = useParamRadial();

    useUnsavedChangesGuard(
        anyDirty,
        'You have unsaved changes for this language. If you leave now they will be lost. Continue?'
    );

    const fetchSummary = async () => {
        const res = await api.get(`/api/admin/parameters/${paramId}/by-language`);
        setMeta(res.data.parameter);
        setLanguages(res.data.languages || []);
        return res.data;
    };

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                setLoading(true);
                await fetchSummary();
                if (!cancelled) setError('');
            } catch (err) {
                console.error(err);
                if (!cancelled) setError('Could not load the parameter data.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paramId]);

    const total = meta?.total_questions ?? 0;

    const squareState = (lang) => COLOR_CLASS[lang.color] || 'is-empty';

    const completionOf = (lang) => {
        if (lang.with_response === 0) return 'empty';
        if (total > 0 && lang.answered >= total) return 'complete';
        return 'partial';
    };

    const topFamilyOptions = useMemo(
        () => [...new Set(languages.map(lang => lang.top_level_family).filter(Boolean))].sort(),
        [languages]
    );
    const familyOptions = useMemo(() => {
        const candidates = filters.top_family
            ? languages.filter(lang => lang.top_level_family === filters.top_family)
            : languages;
        return [...new Set(candidates.map(lang => lang.family).filter(Boolean))].sort();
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

    const resetAll = () => {
        setFilters(INITIAL_FILTERS);
        setSearch('');
    };

    const filteredLanguages = useMemo(() => {
        return languages.filter(lang => {
            if (filters.top_family && lang.top_level_family !== filters.top_family) return false;
            if (filters.family && lang.family !== filters.family) return false;
            if (filters.status in STATUS_LABELS && lang.status !== filters.status) return false;
            // un vecchio filtro "unsure" rimasto salvato nella sessione viene ignorato
            if (['empty', 'partial', 'complete'].includes(filters.completion)
                && completionOf(lang) !== filters.completion) return false;
            return searchMatches(lang, search, ['id', 'name_full', 'top_level_family', 'family', 'grp']);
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

    const blockTopRef = useRef(null);
    const skipInitialScrollRef = useRef(true);
    const skipNextTopScrollRef = useRef(false);
    useEffect(() => {
        if (skipInitialScrollRef.current) { skipInitialScrollRef.current = false; return; }
        if (skipNextTopScrollRef.current) { skipNextTopScrollRef.current = false; return; }
        if (selectedId && blockTopRef.current) {
            blockTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [selectedId]);

    const activeFilterCount =
        (filters.top_family ? 1 : 0) +
        (filters.family ? 1 : 0) +
        (filters.status ? 1 : 0) +
        (filters.completion ? 1 : 0) +
        (search ? 1 : 0);

    const confirmDiscard = () => {
        if (!anyDirty) return true;
        return window.confirm(
            'You have unsaved changes for this language. Switching will discard them. Continue?'
        );
    };

    const loadBlock = async (langId) => {
        setBlock(null);
        setBlockError('');
        setBlockLoading(true);
        setAdminNoteDirty(false);
        setBlockDirty(false);
        try {
            const res = await api.get(`/api/languages/${langId}/parameters/${paramId}/block`);
            setBlock(res.data);
        } catch (err) {
            console.error(err);
            setBlockError('Could not load this language. Try again.');
        } finally {
            setBlockLoading(false);
        }
    };

    const selectLanguage = (langId) => {
        if (langId === selectedId) return;
        if (!confirmDiscard()) return;
        setFocusRequest(null);
        setSelectedId(langId);
        loadBlock(langId);
    };

    const goToIssue = (langId, questionId) => {
        radial.hideNow();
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

    if (loading) {
        return <div className={pageClass} style={{ marginTop: 'var(--form-page-top, 2rem)' }}>Loading...</div>;
    }
    if (error) {
        return <div className={`${pageClass} alert alert-error`} style={{ marginTop: 'var(--form-page-top, 2rem)' }}>{error}</div>;
    }

    const selectedLang = block?.language
        || languages.find(lang => lang.id === selectedId)
        || null;

    const longestIdChars = languages.reduce((longest, lang) => Math.max(longest, lang.id.length), 3);
    const hoveredLang = radial.target && languages.find((lang) => lang.id === radial.target.key);
    const radialLanguage = hoveredLang && {
        ...hoveredLang,
        stats: { answered: hoveredLang.answered, total },
    };

    return (
        <div className={pageClass} style={{ paddingBottom: embedded ? 0 : '8rem' }}>
            <header className="dashboard-hero" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                    <h1 style={{ marginBottom: '0.25rem' }}>
                        {meta?.id} — {meta?.name}
                    </h1>
                    {meta?.short_description && (
                        <p className="muted" style={{ margin: 0, maxWidth: '70ch', whiteSpace: 'pre-wrap' }}>
                            {meta.short_description}
                        </p>
                    )}
                    {meta && !meta.is_active && (
                        <p className="small muted" style={{ marginTop: '0.4rem' }}>
                            <span className="status bad">parameter disabled</span>
                        </p>
                    )}
                </div>
                {isAdmin && (
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <Link to={`/admin/parameters/${paramId}/edit`} className="btn btn--small">Edit definition</Link>
                        <Link to="/admin/parameters" className="btn btn--small">← Parameters</Link>
                    </div>
                )}
            </header>

            <div className="card" style={{
                padding: 'var(--filter-card-pad, 1rem 1.25rem)',
                marginBottom: '1rem',
                border: '1px solid var(--border)',
                position: 'sticky',
                top: 'var(--topbar-height)',
                zIndex: 10,
                background: 'color-mix(in oklab, var(--surface) 75%, transparent)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
            }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--filter-card-gap, 0.75rem)', alignItems: 'end' }}>
                    <FilterField label="Search">
                        <input
                            type="search"
                            placeholder="Language id or name..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={inputStyle}
                        />
                    </FilterField>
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
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'var(--filter-card-actions-top, 0.85rem)', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <button onClick={resetAll} className="btn btn--small">Reset filters</button>
                        <div className="small muted">
                            {filteredLanguages.length} of {languages.length} languages
                            {activeFilterCount > 0 && <span> · {activeFilterCount} active filters</span>}
                        </div>
                    </div>
                    <WizardLegend />
                </div>
            </div>

            {filteredLanguages.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                    No language matches the current filters.
                </div>
            ) : (
                <div
                    className={`param-nav param-nav--wide${radial.target ? ' is-spotlight' : ''}`}
                    style={{ '--longest-id-chars': longestIdChars }}
                >
                    {filteredLanguages.map((lang) => (
                        <button
                            key={lang.id}
                            type="button"
                            onClick={() => selectLanguage(lang.id)}
                            className={`param-btn ${squareState(lang)}${lang.id === selectedId ? ' is-active' : ''}`}
                            aria-label={`${lang.id} (${lang.name_full}) · ${STATUS_LABELS[lang.status] || lang.status} · ${lang.answered}/${total} answered${noticesAriaText(lang.notices, ' · ')}`}
                            onPointerEnter={(e) => { if (e.pointerType !== 'touch') radial.show(lang.id, e.currentTarget); }}
                            onPointerLeave={(e) => { if (e.pointerType !== 'touch') radial.hide(); }}
                            onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) radial.show(lang.id, e.currentTarget, true); }}
                            onBlur={radial.hide}
                        >
                            {lang.id}
                            <ParamBadges notices={lang.notices} />
                        </button>
                    ))}
                </div>
            )}
            <ParamRadial
                square={radial.target}
                param={radialLanguage}
                kind="language"
                onPick={goToIssue}
                onKeep={radial.keep}
                onRelease={radial.hide}
            />

            <div ref={blockTopRef} style={{ scrollMarginTop: '1rem' }}>
                {!selectedId && filteredLanguages.length > 0 && (
                    <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                        Select a language above to view and edit this parameter for it.
                    </div>
                )}

                {selectedId && (
                    <>
                        {selectedLang && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                                <h3 style={{ margin: 0 }}>
                                    {selectedLang.id} <span className="muted" style={{ fontWeight: 400 }}>— {selectedLang.name_full}</span>
                                </h3>
                                {isAdmin && (
                                    <Link to={`/languages/${selectedLang.id}/data`} className="btn btn--small" title="Open the full compilation page of this language">
                                        Open full language ↗
                                    </Link>
                                )}
                            </div>
                        )}
                        {blockLoading && <div className="card muted" style={{ padding: '1.5rem' }}>Loading block…</div>}
                        {blockError && <div className="alert alert-error">{blockError}</div>}
                        {!blockLoading && !blockError && block && (
                            <ParameterBlock
                                key={`${selectedId}-${block.parameter.id}`}
                                parameter={block.parameter}
                                notices={languages.find((lang) => lang.id === selectedId)?.notices}
                                focusRequest={focusRequest}
                                langId={selectedId}
                                isAdmin={isAdmin}
                                onAdminNoteDirtyChange={setAdminNoteDirty}
                                onBlockDirtyChange={setBlockDirty}
                                onSaved={handleSaved}
                            />
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

const inputStyle = { width: '100%', padding: 'var(--filter-card-input-pad, 0.45rem)', fontSize: '0.85rem' };

function FilterField({ label, children }) {
    return (
        <div>
            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, marginBottom: '0.25rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {label}
            </label>
            {children}
        </div>
    );
}
