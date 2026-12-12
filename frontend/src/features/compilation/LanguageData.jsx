import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import { fetchCached, freshCached, prefetchCached } from '../../utils/pageCache';
import FavoriteNav, { FavoriteFlash } from '../../components/FavoriteNav';
import { LANGUAGE_FAVORITES, favoriteNeighbors, useFavorites } from '../../utils/favorites';
import { useAuth } from '../../context/AuthContext';
import ParameterBlock from './ParameterBlock';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';
import { readExampleClipboard, clearExampleClipboard } from '../../utils/exampleClipboard';
import WizardLegend from '../../components/WizardLegend';
import ParamBadges from '../../components/ParamBadges';
import { blockNotices, noticesAriaText, COLOR_CLASS, COLOR_TITLE } from '../../components/notices';
import SquarePopover from './SquarePopover';
import useSquarePopover from './useSquarePopover';
import { saveResponse } from '../../utils/download';
import { quickScrollTo } from '../../utils/quickScroll';
import usePersistentState from '../../utils/usePersistentState';
import { searchMatchesOrIdList, ID_LIST_SEARCH_TITLE } from '../../utils/search';
import WhereBox from './WhereBox';
import { questionCard, useReadingQuestion, useStickyHeadHeight } from './useStickyHead';

export default function LanguageData() {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const linkedTargetRef = useRef(
        searchParams.get('param') || searchParams.get('question')
            ? { param: searchParams.get('param'), question: searchParams.get('question') }
            : null
    );
    const { user } = useAuth();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [switching, setSwitching] = useState(false);
    const [favorites, setFavorites] = useFavorites(LANGUAGE_FAVORITES);
    const [slide, setSlide] = useState(null);
    const latestIdRef = useRef(id);
    const [error, setError] = useState('');
    const [actionInProgress, setActionInProgress] = useState(false);
    const [showSendBackModal, setShowSendBackModal] = useState(false);
    const [sendBackNote, setSendBackNote] = useState('');
    const [adminNoteDirty, setAdminNoteDirty] = useState(false);
    const [blockDirty, setBlockDirty] = useState(false);
    const anyDirty = adminNoteDirty || blockDirty;
    const popover = useSquarePopover();

    const [search, setSearch] = usePersistentState('languageData:search', '');

    useUnsavedChangesGuard(
        anyDirty,
        'You have unsaved changes for this parameter. If you leave now they will be lost. Continue?'
    );

    const confirmDiscardCurrentBlock = () => {
        if (!anyDirty) return true;
        return window.confirm(
            'You have unsaved changes for this parameter. Switching parameter will discard them. Continue?'
        );
    };

    const wizardTopRef = useRef(null);
    const skipInitialScrollRef = useRef(true);
    const skipNextTopScrollRef = useRef(false);
    const [focusRequest, setFocusRequest] = useState(null);
    useEffect(() => {
        if (skipInitialScrollRef.current) {
            skipInitialScrollRef.current = false;
            return;
        }
        if (skipNextTopScrollRef.current) {
            skipNextTopScrollRef.current = false;
            return;
        }
        if (wizardTopRef.current) {
            quickScrollTo(wizardTopRef.current);
        }
    }, [activeIndex]);

    const showData = (payload) => {
        setData(payload);
        setError('');
        setActiveIndex((index) => Math.min(index, Math.max(payload.parameters.length - 1, 0)));
        const linked = linkedTargetRef.current;
        if (linked) {
            linkedTargetRef.current = null;
            const linkedIndex = payload.parameters.findIndex((p) =>
                p.id === linked.param || p.questions.some((q) => q.id === linked.question)
            );
            if (linkedIndex >= 0) {
                if (linked.question) {
                    skipNextTopScrollRef.current = linkedIndex !== activeIndex;
                    setFocusRequest({ questionId: linked.question });
                }
                setActiveIndex(linkedIndex);
            }
        }
    };

    const fetchCompilationData = async () => {
        const requestedId = id;
        try {
            setLoading(true);
            const payload = await fetchCached(user?.id, compilationUrl(requestedId));
            if (requestedId !== latestIdRef.current) return;
            showData(payload);
        } catch (err) {
            console.error(err);
            setError('Could not load the language data.');
        } finally {
            setLoading(false);
        }
    };

    const loadLanguage = async (langId) => {
        setFocusRequest(null);
        const cached = freshCached(user?.id, compilationUrl(langId));
        if (cached) {
            showData(cached);
            setLoading(false);
            setSwitching(false);
            return;
        }
        setSwitching(true);
        try {
            const payload = await fetchCached(user?.id, compilationUrl(langId));
            if (langId !== latestIdRef.current) return;
            showData(payload);
        } catch (err) {
            if (langId !== latestIdRef.current) return;
            console.error(err);
            setError('Could not load the language data.');
        } finally {
            if (langId === latestIdRef.current) {
                setLoading(false);
                setSwitching(false);
            }
        }
    };

    useEffect(() => {
        latestIdRef.current = id;
        loadLanguage(id);
    }, [id]);

    const neighbors = data ? favoriteNeighbors(favorites, data.language) : null;
    const prevId = neighbors?.prev.id;
    const nextId = neighbors?.next.id;
    useEffect(() => {
        if (!data || switching) return;
        if (prevId) prefetchCached(user?.id, compilationUrl(prevId));
        if (nextId && nextId !== prevId) prefetchCached(user?.id, compilationUrl(nextId));
    }, [data, switching, prevId, nextId, user?.id]);

    const mainRef = useRef(null);
    const stickyRef = useRef(null);
    useStickyHeadHeight(mainRef, stickyRef, loading ? null : data?.language.id);
    const [whereQuestionId, whereQuestionRef] = useReadingQuestion(mainRef, stickyRef, data?.parameters[activeIndex]);

    const anchorRef = useRef(null);
    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        if (!anchor || anchor.langId !== data?.language.id) return;
        anchorRef.current = null;
        const card = questionCard(mainRef.current, anchor.questionId);
        if (card) window.scrollBy({ top: card.getBoundingClientRect().top - anchor.top, behavior: 'instant' });
    }, [data]);

    const goToLanguage = useCallback((target, direction) => {
        const questionId = whereQuestionRef.current;
        const card = questionId && questionCard(mainRef.current, questionId);
        anchorRef.current = card ? { langId: target.id, questionId, top: card.getBoundingClientRect().top } : null;
        setSlide({ to: target.id, direction });
        navigate(`/languages/${target.id}/data`, { state: { keepScroll: true } });
    }, [navigate, whereQuestionRef]);

    useEffect(() => {
        const clipboard = readExampleClipboard();
        if (clipboard && clipboard.langId !== id) {
            clearExampleClipboard();
        }
    }, [id]);

    const callWorkflow = async (action, body) => {
        try {
            setActionInProgress(true);
            const res = await api.post(`/api/languages/${id}/workflow/${action}`, body || {});
            alert(res.data.detail || 'Operation completed.');
            await fetchCompilationData();
        } catch (err) {
            alert(err.response?.data?.detail || `Error during: ${action}`);
        } finally {
            setActionInProgress(false);
        }
    };

    const handleSubmit = () => {
        if (!window.confirm("Confirm this language? It will be sent to an admin for review. You can still edit it.")) return;
        callWorkflow('submit');
    };

    const handleValidate = () => {
        if (!window.confirm('Validate this language? If its answers change later, it goes back to draft. The DAG will run in background.')) return;
        callWorkflow('validate');
    };

    const handleSendBack = () => {
        setSendBackNote('');
        setShowSendBackModal(true);
    };

    const submitSendBack = async () => {
        await callWorkflow('send_back', { note: sendBackNote });
        setShowSendBackModal(false);
    };

    if (loading) return <div className="container" style={{ marginTop: 'var(--form-page-top, 2rem)' }}>Loading...</div>;
    if (error) return <div className="container alert alert-error" style={{ marginTop: 'var(--form-page-top, 2rem)' }}>{error}</div>;
    if (!data) return null;

    const { language, parameters } = data;
    const currentParam = parameters[activeIndex];
    const isAdmin = user?.role === 'admin';

    const matchesSearch = (param) => searchMatchesOrIdList(param, search, ['id', 'name']);
    const visibleCount = parameters.filter(matchesSearch).length;

    const hoveredParam = popover.target && parameters.find((p) => p.id === popover.target.key);

    const goToIssue = (paramId, questionId) => {
        popover.hideNow();
        const targetIndex = parameters.findIndex((p) => p.id === paramId);
        if (targetIndex < 0) return;
        if (targetIndex !== activeIndex) {
            if (!confirmDiscardCurrentBlock()) return;
            setAdminNoteDirty(false);
            setBlockDirty(false);
            skipNextTopScrollRef.current = !!questionId;
            setActiveIndex(targetIndex);
        }
        if (questionId) setFocusRequest({ questionId });
    };

    const selectParam = (idx) => {
        if (idx === activeIndex) return;
        if (!confirmDiscardCurrentBlock()) return;
        setAdminNoteDirty(false);
        setBlockDirty(false);
        setFocusRequest(null);
        setActiveIndex(idx);
    };

    const status = language.status || 'draft';
    const rejectionNote = status === 'draft' ? language.rejection_note : null;

    return (
        <main ref={mainRef} className="container" style={{ marginTop: 'var(--form-page-top, 2rem)', paddingBottom: '10rem' }}>
            <FavoriteFlash
                kind={LANGUAGE_FAVORITES}
                current={language}
                slide={slide}
                onDone={() => setSlide(null)}
                where={currentParam && { color: currentParam.color, label: currentParam.id }}
            />
            <div className={`fav-switch${switching ? ' is-switching' : ''}`}>
                <div
                    key={language.id}
                    className={`fav-switch__body${slide?.to === language.id ? ` is-from-${slide.direction}` : ''}`}
                >
                    <div ref={stickyRef} className="card sticky-head">
                        <div className="sticky-head__row">
                            <FavoriteNav
                                kind={LANGUAGE_FAVORITES}
                                current={language}
                                favorites={favorites}
                                setFavorites={setFavorites}
                                neighbors={neighbors}
                                onGo={goToLanguage}
                            />
                            {currentParam ? (
                                <WhereBox
                                    color={currentParam.color}
                                    label={currentParam.id}
                                    title={`${currentParam.id} — ${currentParam.name}`}
                                    questionId={whereQuestionId}
                                />
                            ) : <span />}
                            <div className="sticky-head__actions">
                                {!isAdmin && status === 'draft' && (
                                    <button className="btn btn--primary" disabled={actionInProgress} onClick={handleSubmit}>
                                        {actionInProgress ? '...' : 'Confirm'}
                                    </button>
                                )}
                                {isAdmin && status === 'submitted' && (
                                    <>
                                        <button
                                            className="btn"
                                            style={{ background: 'var(--ok-solid)', color: '#fff', borderColor: 'color-mix(in oklab, var(--ok-solid) 75%, black)' }}
                                            disabled={actionInProgress}
                                            onClick={handleValidate}
                                        >
                                            {actionInProgress ? '...' : 'Validate'}
                                        </button>
                                        <button
                                            className="btn"
                                            style={{ background: 'var(--brand)', color: '#fff', borderColor: 'color-mix(in oklab, var(--brand) 75%, black)' }}
                                            disabled={actionInProgress}
                                            onClick={handleSendBack}
                                        >
                                            {actionInProgress ? '...' : 'Send back'}
                                        </button>
                                    </>
                                )}
                                <ExportParametricButton languageId={language.id} isAdmin={isAdmin} />
                            </div>
                        </div>
                    </div>

                    <div className="card" style={{ marginTop: 0, marginBottom: '1rem', padding: 'var(--ld-header-pad, 1.5rem 2rem)' }}>
                        {rejectionNote && (
                            <div className="lang-rejection-note" style={{ marginTop: 0, marginBottom: 'var(--form-col-gap, 1.5rem)' }}>
                                <strong>Admin feedback:</strong> {rejectionNote}
                            </div>
                        )}
                        <LanguageMetaGrid language={language} isAdmin={isAdmin} />
                    </div>

                    {showSendBackModal && (
                        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
                            <div className="card" style={{ width: '500px', maxWidth: '92vw', padding: 'var(--form-box-pad-lg, 1.5rem)' }}>
                                <h3 style={{ marginTop: 0, color: 'var(--bad)' }}>Send back to the user</h3>
                                <p className="muted">The language goes back to draft and the user can edit it again. Enter a note (optional) that will be shown to them.</p>
                                <textarea
                                    rows="4"
                                    value={sendBackNote}
                                    onChange={e => setSendBackNote(e.target.value)}
                                    placeholder="E.g.: section X is incomplete, please review the answers for parameters Y..."
                                    style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)', resize: 'vertical' }}
                                />
                                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                                    <button className="btn" onClick={() => setShowSendBackModal(false)}>Cancel</button>
                                    <button
                                        className="btn"
                                        style={{ background: 'var(--brand)', color: '#fff', borderColor: 'color-mix(in oklab, var(--brand) 75%, black)' }}
                                        disabled={actionInProgress}
                                        onClick={submitSendBack}
                                    >
                                        {actionInProgress ? '...' : 'Confirm send back'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search parameter by id or name…"
                            aria-label="Search parameter"
                            title={ID_LIST_SEARCH_TITLE}
                            style={{ flex: '0 1 260px', padding: 'var(--form-input-pad, 0.5rem)' }}
                        />
                        <div style={{ marginLeft: 'auto' }}>
                            <WizardLegend />
                        </div>
                    </div>

                    {visibleCount === 0 && (
                        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                            No parameter matches the search.
                        </div>
                    )}

                    <div ref={wizardTopRef} className="param-nav" style={{ scrollMarginTop: 'calc(var(--ld-sticky-h, 0px) + 1rem)' }}>
                        {parameters.map((param, idx) => {
                            if (!matchesSearch(param)) return null;
                            const { answered = 0, total = 0 } = param.stats || {};
                            const stateClass = COLOR_CLASS[param.color] || 'is-empty';

                            const isActive = idx === activeIndex;

                            return (
                                <button
                                    key={param.id}
                                    onClick={() => selectParam(idx)}
                                    className={`param-btn ${stateClass}${isActive ? ' is-active' : ''}`}
                                    aria-label={`${param.id}: ${COLOR_TITLE[param.color] || ''} — ${answered}/${total} answered${noticesAriaText(param.notices, ' — ')}`}
                                    {...popover.triggerProps(param.id)}
                                >
                                    {param.id}
                                    <ParamBadges notices={param.notices} />
                                </button>
                            );
                        })}
                    </div>
                    <SquarePopover popover={popover} param={hoveredParam} onPick={goToIssue} />

                    {currentParam && (
                        <ParameterBlock
                            key={`${language.id}:${currentParam.id}`}
                            parameter={currentParam}
                            notices={blockNotices(currentParam)}
                            focusRequest={focusRequest}
                            langId={language.id}
                            isAdmin={isAdmin}
                            onAdminNoteDirtyChange={setAdminNoteDirty}
                            onBlockDirtyChange={setBlockDirty}
                            onSaved={async () => {
                                // prima ricarica, poi avanza
                                await fetchCompilationData();
                                const nextIndex = parameters.findIndex((param, idx) => idx > activeIndex && matchesSearch(param));
                                if (nextIndex >= 0) {
                                    setFocusRequest(null);
                                    setAdminNoteDirty(false);
                                    setBlockDirty(false);
                                    setActiveIndex(nextIndex);
                                }
                            }}
                            onReload={() => {
                                setFocusRequest(null);
                                setAdminNoteDirty(false);
                                setBlockDirty(false);
                                fetchCompilationData();
                            }}
                        />
                    )}
                </div>
            </div>
        </main>
    );
}

const compilationUrl = (langId) => `/api/languages/${langId}/compilation`;

function MetaRow({ label, value }) {
    const display = value === null || value === undefined || value === '' ? <span className="muted">—</span> : value;
    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'var(--ld-meta-label-w, 140px) 1fr', alignItems: 'baseline', gap: 'var(--ld-meta-gap, 1rem)' }}>
            <span style={{
                fontSize: 'var(--fs-sm)',
                fontWeight: 'var(--fw-bold)',
                textTransform: 'uppercase',
                letterSpacing: 'var(--ls-caps)',
                color: 'var(--text-muted)',
                textAlign: 'right',
            }}>{label}</span>
            <span style={{ fontSize: 'var(--ld-meta-fs, var(--fs-1))', fontWeight: 'var(--fw-regular)', color: 'var(--text)', lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {display}
            </span>
        </div>
    );
}

function LanguageMetaGrid({ language, isAdmin }) {
    const formatCoord = (value) => (value === null || value === undefined ? null : Number(value).toFixed(2));
    const assigned = language.assigned_user
        ? `${language.assigned_user.name || ''} ${language.assigned_user.surname || ''}`.trim() || null
        : null;

    return (
        <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: 'var(--ld-meta-colgap, 4rem)',
            rowGap: 'var(--ld-meta-rowgap, 0.8rem)',
            alignItems: 'flex-start',
        }}>
            <div style={{ flex: '0 1 auto', minWidth: 'min(300px, 100%)', maxWidth: '480px', display: 'flex', flexDirection: 'column', gap: 'var(--ld-meta-rowgap, 0.8rem)' }}>
                <MetaRow label="Top-level family" value={language.top_level_family} />
                <MetaRow label="Subfamily" value={language.family} />
                <MetaRow label="Group" value={language.grp} />
                <MetaRow label="Historical" value={language.historical_language ? 'Yes' : 'No'} />
                <MetaRow label="ISO code" value={language.isocode} />
                <MetaRow label="Glottocode" value={language.glottocode} />
            </div>
            <div style={{ flex: '1 1 400px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ld-meta-rowgap, 0.8rem)' }}>
                <MetaRow label="Location" value={language.location} />
                <MetaRow label="Latitude" value={formatCoord(language.latitude)} />
                <MetaRow label="Longitude" value={formatCoord(language.longitude)} />
                <MetaRow label="Supervisor" value={language.supervisor} />
                <MetaRow label="Informant" value={language.informant} />
                <MetaRow label="Source" value={language.source} />
                {isAdmin && <MetaRow label="Assigned to" value={assigned} />}
            </div>
        </div>
    );
}

function ExportParametricButton({ languageId, isAdmin }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const menuRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [open]);

    const download = async (format) => {
        setBusy(true);
        try {
            const res = await api.get(
                `/api/export/language/${languageId}/${format}`,
                { responseType: 'blob' }
            );
            saveResponse(res, format === 'pdf'
                ? `PCM_${languageId}.pdf`
                : `PCM_${languageId}.xlsx`);
        } catch {
            alert("Error during export.");
        } finally {
            setBusy(false);
            setOpen(false);
        }
    };

    if (!isAdmin) {
        return (
            <button
                type="button"
                className="btn"
                onClick={() => download('xlsx')}
                disabled={busy}
                title="Export the examples of this language"
            >
                {busy ? 'Exporting…' : 'Export examples (.xlsx)'}
            </button>
        );
    }

    return (
        <div ref={menuRef} style={{ position: 'relative', display: 'inline-block' }}>
            <button
                type="button"
                className="btn"
                onClick={() => setOpen(prev => !prev)}
                disabled={busy}
                title="Export Database_model + Examples + Answers + Admin Notes"
                aria-haspopup="menu"
                aria-expanded={open}
            >
                {busy ? 'Exporting…' : 'Export parametric data ▾'}
            </button>
            {open && (
                <div
                    role="menu"
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        right: 0,
                        minWidth: 220,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 6,
                        boxShadow: 'var(--shadow)',
                        zIndex: 50,
                        overflow: 'hidden',
                    }}
                >
                    <DropdownItem onClick={() => download('xlsx')}>Excel (.xlsx)</DropdownItem>
                    <DropdownItem onClick={() => download('pdf')}>PDF (.pdf)</DropdownItem>
                </div>
            )}
        </div>
    );
}

function DropdownItem({ onClick, children }) {
    return (
        <button
            type="button"
            role="menuitem"
            onClick={onClick}
            style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '0.55rem 0.9rem',
                background: 'transparent',
                border: 'none',
                color: 'var(--text)',
                cursor: 'pointer',
                fontSize: 'var(--fs-md)',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-2)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
        >
            {children}
        </button>
    );
}
