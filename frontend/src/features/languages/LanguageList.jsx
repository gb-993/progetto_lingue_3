import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { searchMatchesOrIdList, compareText, ID_LIST_SEARCH_TITLE } from '../../utils/search';
import { familyOptionsFor, groupOptionsFor, withFamilyFilter } from '../../utils/languageFamilyFilters';
import usePersistentState from '../../utils/usePersistentState';
import ConfirmDialog from '../../components/ConfirmDialog';
import NoticeToast from '../../components/NoticeToast';
import { RowActionsMenu, DropdownItem, MenuButton, ActionsHeader, ActionsCell } from '../../components/ActionsMenu';
import LanguageMap from './LanguageMap';
import { downloadBlob, saveBlob, saveResponse } from '../../utils/download';
import useJobPolling from '../../utils/useJobPolling';
import { COMPLETION_META } from '../../utils/completion';
import { FavoriteStar } from '../../components/FavoriteNav';
import { LANGUAGE_FAVORITES, useFavoriteToggle } from '../../utils/favorites';

// Asse B (review): senza colori
const STATUS_BADGE = {
    draft: { label: 'Draft', cls: '' },
    submitted: { label: 'Under review', cls: '' },
    validated: { label: 'Validated', cls: '' },
};

function StatusBadge({ status }) {
    const meta = STATUS_BADGE[status] || STATUS_BADGE.draft;
    return (
        <span className={`status ${meta.cls}`} style={{ padding: '0.15rem 0.55rem' }}>
            {meta.label}
        </span>
    );
}

function CompletionBadge({ completion, forced }) {
    const meta = COMPLETION_META[completion] || COMPLETION_META.empty;
    return (
        <span
            className={`status ${meta.cls}`}
            style={{ padding: '0.15rem 0.55rem' }}
            title={forced ? 'Forced by a super-admin' : 'Computed from the parameter squares'}
        >
            {meta.label}{forced ? ' *' : ''}
        </span>
    );
}

const INITIAL_FILTERS = {
    top_family: [],
    family: [],
    grp: [],
    historical: [],
    status: [],
    completion: [],
};

const HISTORICAL_LABELS = { historical: 'Historical', 'non-historical': 'Non-historical' };

export default function LanguageList() {
    const [languages, setLanguages] = useState([]);
    const [search, setSearch] = usePersistentState('languages:search', '');
    const [filters, setFilters] = usePersistentState('languages:filters:v3', INITIAL_FILTERS);
    const [options, setOptions] = useState({ opt_top_families: [], opt_families: [], opt_groups: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    // lingue escluse a mano
    const [excludedIds, setExcludedIds] = useState(() => new Set());
    const [exporting, setExporting] = useState(false);
    const [globalBackup, setGlobalBackup] = useState(false);
    const [mapOpen, setMapOpen] = usePersistentState('languages:mapOpen', true);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [dialog, setDialog] = useState(null);
    const [notice, setNotice] = useState(null);
    const [exportJob, setExportJob] = useState(null);
    const exportStartedAtRef = useRef(null);
    const [recomputeJob, setRecomputeJob] = useState(null);
    const [recomputing, setRecomputing] = useState(false);
    const mapExportRef = useRef(null);
    const navigate = useNavigate();

    const { isAdmin } = useAuth();

    // funzione stabile per il timer del toast
    const dismissNotice = useCallback(() => setNotice(null), []);
    const notify = (type, text) => setNotice({ type, text });
    const favorites = useFavoriteToggle(LANGUAGE_FAVORITES, (text) => notify('error', text));

    const reloadLanguages = async () => {
        const res = await api.get('/api/admin/languages');
        setLanguages(res.data || []);
    };

    useEffect(() => {
        const load = async () => {
            try {
                const [langsRes, optsRes] = await Promise.all([
                    api.get('/api/admin/languages'),
                    api.get('/api/tablea/options').catch(() => ({ data: {} })),
                ]);
                setLanguages(langsRes.data || []);
                setOptions({
                    opt_top_families: optsRes.data.opt_top_families || [],
                    opt_families: optsRes.data.opt_families || [],
                    opt_groups: optsRes.data.opt_groups || [],
                });
            } catch (err) {
                console.error('Errore nel recupero delle lingue', err);
                setError('Could not load the languages.');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const onDuplicate = (lang) => {
        // default: id + "2"
        const baseId = (lang.id || '').replace(/\d+$/, '') || lang.id;
        const baseName = (lang.name_full || '').replace(/\d+$/, '') || lang.name_full;

        setDialog({
            title: `Duplicate "${lang.name_full}" (${lang.id})`,
            message: 'Creates a copy of this language with all its answers, examples and parameter values.',
            fields: [
                { name: 'id', label: 'New language ID (max 10 characters)', initial: `${baseId}2`, autoFocus: true },
                { name: 'name', label: 'New language name', initial: `${baseName}2` },
            ],
            confirmLabel: 'Duplicate',
            confirmEnabled: (values) => values.id.trim().length > 0,
            onConfirm: async (values) => {
                const res = await api.post(
                    `/api/admin/languages/${encodeURIComponent(lang.id)}/duplicate`,
                    { new_id: values.id.trim(), new_name: values.name.trim() || undefined }
                );
                await reloadLanguages();
                notify('success', `Created "${res.data.name_full}" (${res.data.id}).`);
            },
        });
    };

    const onDelete = (lang) => {
        setDialog({
            title: `Delete "${lang.name_full}" (${lang.id})`,
            danger: true,
            message: (
                <>
                    <p style={{ margin: '0 0 0.5rem' }}><strong>This will permanently delete:</strong></p>
                    <ul style={{ margin: '0 0 0.75rem', paddingLeft: '1.2rem' }}>
                        <li>All answers, examples and answer-motivation links of this language</li>
                        <li>All parameter values, evaluations and admin notes</li>
                        <li>All saved backups (Submissions) of this language and their contents</li>
                        <li>All historical ID aliases of this language</li>
                    </ul>
                    <p style={{ margin: '0 0 0.5rem' }}><strong>What will NOT be deleted:</strong></p>
                    <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                        <li>History audit log (a "delete" event will be added there)</li>
                        <li>Archived answers (from removed questions) referring to this id</li>
                    </ul>
                </>
            ),
            fields: [
                { name: 'confirm', label: `Type the language ID (${lang.id}) to confirm`, placeholder: lang.id, autoFocus: true },
            ],
            confirmLabel: 'Delete permanently',
            confirmEnabled: (values) => values.confirm.trim() === lang.id,
            onConfirm: async () => {
                await api.delete(`/api/admin/languages/${encodeURIComponent(lang.id)}`);
                await reloadLanguages();
                notify('success', `Language "${lang.name_full}" (${lang.id}) deleted.`);
            },
        });
    };

    const handleMultiFilter = (name, value) => {
        setFilters(prev => withFamilyFilter(languages, prev, name, value, 'top_level_family'));
    };

    const resetAll = () => {
        setFilters(INITIAL_FILTERS);
        setSearch('');
    };

    const filteredFamilyOptions = useMemo(
        () => familyOptionsFor(languages, filters, 'top_level_family', options.opt_families),
        [languages, options.opt_families, filters]
    );
    const filteredGroupOptions = useMemo(
        () => groupOptionsFor(languages, filters, 'top_level_family', options.opt_groups),
        [languages, options.opt_groups, filters]
    );

    const filteredLanguages = useMemo(() => {
        return languages.filter(lang => {
            if (!isAdmin) return true;
            if (filters.top_family.length > 0 && !filters.top_family.includes(lang.top_level_family)) return false;
            if (filters.family.length > 0 && !filters.family.includes(lang.family)) return false;
            if (filters.grp.length > 0 && !filters.grp.includes(lang.grp)) return false;
            if (filters.historical.length > 0 && !filters.historical.includes(lang.historical_language ? 'historical' : 'non-historical')) return false;
            if (filters.status.length > 0 && !filters.status.includes(lang.status)) return false;
            if (filters.completion.length > 0 && !filters.completion.includes(lang.completion)) return false;
            return searchMatchesOrIdList(lang, search, ['id', 'name_full']);
        }).sort((a, b) => compareText(a.id, b.id));
    }, [languages, filters, search, isAdmin]);

    const activeFilterCount =
        (filters.top_family.length > 0 ? 1 : 0) +
        (filters.family.length > 0 ? 1 : 0) +
        (filters.grp.length > 0 ? 1 : 0) +
        (filters.historical.length > 0 ? 1 : 0) +
        (filters.status.length > 0 ? 1 : 0) +
        (filters.completion.length > 0 ? 1 : 0) +
        (search ? 1 : 0);

    // lingue usate da mappa, distanze ed export
    const effectiveLanguages = useMemo(
        () => filteredLanguages.filter(lang => !excludedIds.has(lang.id)),
        [filteredLanguages, excludedIds]
    );
    const targetIds = effectiveLanguages.map(lang => lang.id);

    const visibleExcludedCount = filteredLanguages.reduce(
        (acc, lang) => acc + (excludedIds.has(lang.id) ? 1 : 0),
        0
    );
    const allFilteredIncluded = filteredLanguages.length > 0 && visibleExcludedCount === 0;

    const toggleRow = (id) => {
        setExcludedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const toggleAll = () => {
        setExcludedIds(prev => {
            const next = new Set(prev);
            if (allFilteredIncluded) {
                filteredLanguages.forEach(lang => next.add(lang.id));
            } else {
                filteredLanguages.forEach(lang => next.delete(lang.id));
            }
            return next;
        });
    };

    const clearExclusions = () => setExcludedIds(new Set());

    const onExportMetadata = async () => {
        setExporting(true);
        try {
            await downloadBlob(
                api.post('/api/admin/export/languages-list/xlsx',
                    { lang_ids: targetIds },
                    { responseType: 'blob' }
                ),
                'PCM_languages.xlsx'
            );
        } catch {
            notify('error', 'Error while exporting the metadata.');
        } finally {
            setExporting(false);
        }
    };

    const onStartExportZip = async () => {
        setExporting(true);
        setExportJob(null);
        exportStartedAtRef.current = Date.now();
        try {
            const res = await api.post(
                '/api/admin/export/languages/zip',
                { lang_ids: targetIds }
            );
            const jobId = res.data?.job_id;
            if (!jobId) throw new Error('Server did not return a job_id.');
            setExportJob({ jobId, state: null, error: null });
        } catch (err) {
            notify('error', getApiErrorMessage(err, 'Could not start the backup.'));
            setExporting(false);
        }
    };

    const onCancelExport = () => {
        // il job continua sul server
        setExporting(false);
        setExportJob(null);
    };

    const exportJobId = exportJob?.jobId;
    const updateExportJob = (patch) =>
        setExportJob(prev => prev?.jobId === exportJobId ? { ...prev, ...patch } : prev);

    useJobPolling(exportJobId ? `/api/admin/export/languages/zip/status/${exportJobId}` : null, {
        onUpdate: (state) => updateExportJob({ state }),
        onFinished: async (state, isCancelled) => {
            if (state.error) {
                updateExportJob({ error: state.error });
                setExporting(false);
                return;
            }
            try {
                const res = await api.get(
                    `/api/admin/export/languages/zip/download/${exportJobId}`,
                    { responseType: 'blob' }
                );
                saveResponse(res, 'PCM_backup.zip');
            } catch (err) {
                notify('error', getApiErrorMessage(err, 'Could not download the backup file.'));
            }
            if (!isCancelled()) {
                setExporting(false);
                setExportJob(null);
            }
        },
        onError: (err) => {
            updateExportJob({ error: err.response?.data?.detail || 'Error polling export job.' });
            setExporting(false);
        },
    });

    const onStartRecompute = () => {
        setDialog({
            title: 'Recompute final values',
            message: 'Re-runs the parameter DAG and consolidate step on every language. Can take some minutes on large datasets.',
            confirmLabel: 'Recompute',
            onConfirm: () => { startRecompute(); },
        });
    };

    const startRecompute = async () => {
        setRecomputing(true);
        setRecomputeJob(null);
        try {
            const res = await api.post('/api/admin/recompute/all');
            const jobId = res.data?.job_id;
            if (!jobId) throw new Error('Server did not return a job_id.');
            setRecomputeJob({ jobId, state: null, error: null });
        } catch (err) {
            notify('error', getApiErrorMessage(err, 'Could not start recompute.'));
            setRecomputing(false);
        }
    };

    const onCancelRecompute = () => {
        // il job continua sul server
        setRecomputing(false);
        setRecomputeJob(null);
    };

    const recomputeJobId = recomputeJob?.jobId;
    const updateRecomputeJob = (patch) =>
        setRecomputeJob(prev => prev?.jobId === recomputeJobId ? { ...prev, ...patch } : prev);

    useJobPolling(recomputeJobId ? `/api/admin/recompute/status/${recomputeJobId}` : null, {
        onUpdate: (state) => updateRecomputeJob({ state }),
        onFinished: (state) => {
            if (state.error) {
                updateRecomputeJob({ error: state.error });
            } else {
                const errCount = state.report?.errors_count || 0;
                const total = state.report?.languages_processed || 0;
                const formulaErrors = state.report?.formula_errors || [];
                if (errCount > 0) {
                    notify('error', `Recompute completed with ${errCount} error(s) over ${total} language(s). See server logs for details.`);
                } else if (formulaErrors.length > 0) {
                    // condizioni inutilizzabili: quei parametri valgono "?" in tutte le lingue
                    const names = formulaErrors.map(formulaError => formulaError.param_id).join(', ');
                    notify('error', `Recompute completed on ${total} language(s), but the implicational condition of ${names} cannot be used: those values are set to "?". Open the Debug page of any language for details.`);
                } else {
                    notify('success', `Recompute completed on ${total} language(s).`);
                }
                setRecomputeJob(null);
            }
            setRecomputing(false);
        },
        onError: (err) => {
            updateRecomputeJob({ error: err.response?.data?.detail || 'Error polling recompute job.' });
            setRecomputing(false);
        },
    });

    const onExportMap = async () => {
        if (!mapExportRef.current) {
            notify('error', 'The map is not ready yet — open it and wait for it to render.');
            return;
        }
        setExporting(true);
        try {
            const blob = await mapExportRef.current.exportPng();
            const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            saveBlob(blob, `PCM_map_${dateStamp}.png`);
        } catch (err) {
            console.error(err);
            notify('error', 'Could not export the map (rendering not complete or canvas blocked).');
        } finally {
            setExporting(false);
        }
    };

    const onExportGcd = async () => {
        setExporting(true);
        try {
            const res = await api.post(
                '/api/admin/export/languages/gcd-txt',
                { lang_ids: targetIds },
                { responseType: 'blob' }
            );
            const skippedHeader = res.headers['x-skipped-languages'];
            if (skippedHeader) {
                const ids = skippedHeader.split(',').filter(Boolean);
                notify('warning',
                    `${ids.length} language(s) have no coordinates and have been excluded from the GCD matrix:\n` +
                    ids.join(', ')
                );
            }
            saveResponse(res, 'gcd.txt', 'text/plain;charset=utf-8');
        } catch (err) {
            // l'errore può arrivare come JSON dentro il blob
            let msg = "Error while exporting the GCD distances.";
            const blob = err?.response?.data;
            if (blob instanceof Blob) {
                try {
                    const text = await blob.text();
                    const json = JSON.parse(text);
                    if (json?.detail) msg = json.detail;
                } catch { /* non-JSON, ignora */ }
            }
            notify('error', msg);
        } finally {
            setExporting(false);
        }
    };

    const onGlobalBackup = () => {
        setDialog({
            title: 'Full languages backup',
            message: 'Snapshot of every language (definitions + answers). This may take a while. You will find it in History → Full backups.',
            fields: [
                { name: 'note', label: 'Optional note', placeholder: 'Leave empty to skip', autoFocus: true },
            ],
            confirmLabel: 'Start backup',
            onConfirm: (values) => { runGlobalBackup(values.note); },
        });
    };

    const runGlobalBackup = async (note) => {
        setGlobalBackup(true);
        try {
            await api.post('/api/admin/backups/create-all', { note });
            notify('success', 'Global languages backup completed. You can find it in History → Full backups.');
        } catch (err) {
            console.error(err);
            notify('error', getApiErrorMessage(err, 'Error while creating the languages backup.'));
        } finally {
            setGlobalBackup(false);
        }
    };

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Languages</h1>
            </header>

            {isAdmin && (
                <div className={`card filter-card${filtersOpen ? '' : ' is-collapsed'}`} style={{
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
                    <button
                        type="button"
                        className="filter-card-toggle"
                        onClick={() => setFiltersOpen(open => !open)}
                        aria-expanded={filtersOpen}
                    >
                        <span>{filtersOpen ? '▾' : '▸'} Filters</span>
                        {activeFilterCount > 0 && <span className="filter-count">{activeFilterCount}</span>}
                    </button>
                    <div className="filter-card-body">
                    <div className="filter-grid">
                        <FilterField label="Search">
                            <input
                                type="search"
                                placeholder="Search ID or name..."
                                title={ID_LIST_SEARCH_TITLE}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                style={inputStyle}
                            />
                        </FilterField>
                        <FilterField label="Top Family">
                            <MultiSelect
                                value={filters.top_family}
                                options={options.opt_top_families}
                                onChange={(selected) => handleMultiFilter('top_family', selected)}
                                placeholder="All"
                            />
                        </FilterField>
                        <FilterField label="Subfamily">
                            <MultiSelect
                                value={filters.family}
                                options={filteredFamilyOptions}
                                onChange={(selected) => handleMultiFilter('family', selected)}
                                placeholder="All"
                            />
                        </FilterField>
                        <FilterField label="Group">
                            <MultiSelect
                                value={filters.grp}
                                options={filteredGroupOptions}
                                onChange={(selected) => handleMultiFilter('grp', selected)}
                                placeholder="All"
                            />
                        </FilterField>
                        <FilterField label="Historical">
                            <MultiSelect
                                value={filters.historical}
                                options={Object.keys(HISTORICAL_LABELS)}
                                labelOf={(option) => HISTORICAL_LABELS[option]}
                                onChange={(selected) => setFilters(prev => ({ ...prev, historical: selected }))}
                            />
                        </FilterField>
                        <FilterField label="Completion">
                            <MultiSelect
                                value={filters.completion}
                                options={Object.keys(COMPLETION_META)}
                                labelOf={(option) => COMPLETION_META[option].label}
                                onChange={(selected) => setFilters(prev => ({ ...prev, completion: selected }))}
                            />
                        </FilterField>
                        <FilterField label="Compilation">
                            <MultiSelect
                                value={filters.status}
                                options={Object.keys(STATUS_BADGE)}
                                labelOf={(option) => STATUS_BADGE[option].label}
                                onChange={(selected) => setFilters(prev => ({ ...prev, status: selected }))}
                            />
                        </FilterField>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'var(--filter-card-actions-top, 0.85rem)', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <button onClick={resetAll} className="btn">Reset filters</button>
                            <div className="muted">
                                {effectiveLanguages.length} of {languages.length} languages
                                {activeFilterCount > 0 && <span> · {activeFilterCount} active filters</span>}
                                {visibleExcludedCount > 0 && (
                                    <span> · <strong>{visibleExcludedCount} excluded</strong></span>
                                )}
                                {excludedIds.size > visibleExcludedCount && (
                                    <span> · {excludedIds.size - visibleExcludedCount} hidden excluded</span>
                                )}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            {excludedIds.size > 0 && (
                                <button
                                    onClick={clearExclusions}
                                    className="btn"
                                    title="Re-include every excluded language (also those outside the current filter)"
                                >
                                    Clear exclusions
                                </button>
                            )}
                            {isAdmin && (
                                <>
                                    <MenuButton label="Download">
                                        <DropdownItem onClick={onExportMetadata} disabled={exporting || targetIds.length === 0}>
                                            Export language metadata (.xlsx)
                                        </DropdownItem>
                                        <DropdownItem onClick={onStartExportZip} disabled={exporting || targetIds.length === 0}>
                                            Export backup (.zip)
                                        </DropdownItem>
                                        <DropdownItem onClick={onExportMap} disabled={exporting || !mapOpen}>
                                            {mapOpen ? 'Map (.png)' : 'Map (.png) — open the map first'}
                                        </DropdownItem>
                                        <DropdownItem onClick={onExportGcd} disabled={exporting || targetIds.length === 0}>
                                            Geographic distances (.txt)
                                        </DropdownItem>
                                    </MenuButton>
                                    <MenuButton label="Maintenance">
                                        <DropdownItem onClick={onStartRecompute} disabled={recomputing}>
                                            {recomputing ? 'Recomputing…' : 'Recompute final values'}
                                        </DropdownItem>
                                        <DropdownItem onClick={onGlobalBackup} disabled={globalBackup}>
                                            {globalBackup ? 'Backing up…' : 'Full Languages Backup'}
                                        </DropdownItem>
                                    </MenuButton>
                                </>
                            )}
                            {isAdmin && (
                                <Link to="/languages/add" className="btn btn--primary">Add Language</Link>
                            )}
                        </div>
                    </div>
                    </div>
                </div>
            )}

            {/* da chiusa la mappa non viene montata */}
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1rem' }}>
                <button
                    type="button"
                    onClick={() => setMapOpen(open => !open)}
                    aria-expanded={mapOpen}
                    style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.6rem 1rem',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--text)',
                        font: 'inherit',
                    }}
                >
                    <span style={{
                        fontWeight: 'var(--fw-bold)', fontSize: 'var(--fs-sm)', textTransform: 'uppercase',
                        letterSpacing: 'var(--ls-caps)', color: 'var(--text-muted)',
                    }}>
                        Map · {effectiveLanguages.length} languages
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
                        {mapOpen ? '▾ Hide' : '▸ Show'}
                    </span>
                </button>
                {mapOpen && (
                    <LanguageMap
                        ref={mapExportRef}
                        languages={effectiveLanguages}
                        filters={filters}
                        allTopFamilies={options.opt_top_families}
                        allFamilies={options.opt_families}
                        allGroups={options.opt_groups}
                    />
                )}
            </div>

            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                {error && <div style={{ color: 'var(--brand)', padding: '1rem' }}>{error}</div>}
                <table className="table table--vcenter table--even" style={{ '--even-cols': 6 }}>
                    <thead>
                        <tr>
                            <th className="col-fit" title="Checked = included in map, distances and exports">
                                <span style={{ display: 'block', fontSize: 'var(--fs-sm)', fontWeight: 'var(--fw-bold)', textTransform: 'uppercase', letterSpacing: 'var(--ls-caps)', color: 'var(--text-muted)' }}>
                                    Incl.
                                </span>
                                <input
                                    type="checkbox"
                                    checked={allFilteredIncluded}
                                    onChange={toggleAll}
                                    title="Include / exclude all visible languages"
                                />
                            </th>
                            <th className="col-fit">ID</th>
                            <th>Name</th>
                            <th className="hide-mobile" title="Completion of the parameter squares (automatic)">Completion</th>
                            <th className="hide-mobile" title="Compilation/review status">Compilation</th>
                            <th className="hide-mobile">Top family</th>
                            <th className="hide-mobile">Subfamily</th>
                            <th className="hide-mobile">Group</th>
                            <th className="col-fit">
                                <FavoriteStar all isFavorite={favorites.allFavorite(filteredLanguages)} onToggle={() => favorites.toggleAll(filteredLanguages)} />
                            </th>
                            <ActionsHeader />
                        </tr>
                    </thead>
                    <tbody>
                        {loading && (
                            <tr>
                                <td colSpan="10" className="muted" style={{ textAlign: 'center', padding: '2rem' }}>Loading languages…</td>
                            </tr>
                        )}
                        {!loading && filteredLanguages.map(lang => (
                            <tr key={lang.id}>
                                <td className="col-fit">
                                    <input
                                        type="checkbox"
                                        checked={!excludedIds.has(lang.id)}
                                        onChange={() => toggleRow(lang.id)}
                                        title="Uncheck to exclude from map, distances and exports"
                                    />
                                </td>
                                <td className="col-fit" style={{ fontWeight: 'var(--fw-bold)' }}>{lang.id}</td>
                                <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{lang.name_full}</td>
                                <td className="hide-mobile"><CompletionBadge completion={lang.completion} forced={!!lang.completion_override} /></td>
                                <td className="hide-mobile"><StatusBadge status={lang.status} /></td>
                                <td className="muted hide-mobile">{lang.top_level_family || '—'}</td>
                                <td className="muted hide-mobile">{lang.family || '—'}</td>
                                <td className="muted hide-mobile">{lang.grp || '—'}</td>
                                <td className="col-fit">
                                    <FavoriteStar isFavorite={favorites.favoriteIds.has(lang.id)} onToggle={() => favorites.toggle(lang)} />
                                </td>
                                <ActionsCell>
                                        <Link to={`/languages/${lang.id}/data`} className="btn btn--primary">Data</Link>
                                        {isAdmin && (
                                            <>
                                                <Link to={`/languages/${lang.id}/edit`} className="btn">Edit</Link>
                                                <RowActionsMenu items={[
                                                    { label: 'Duplicate…', onClick: () => onDuplicate(lang) },
                                                    { label: 'Debug', onClick: () => navigate(`/languages/${lang.id}/debug`) },
                                                    { label: 'Delete…', danger: true, onClick: () => onDelete(lang) },
                                                ]} />
                                            </>
                                        )}
                                </ActionsCell>
                            </tr>
                        ))}
                        {filteredLanguages.length === 0 && !loading && (
                            <tr>
                                <td colSpan="10" style={{ textAlign: 'center', padding: '2rem' }}>No language found.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {(exporting || exportJob) && (
                <ExportProgressToast
                    job={exportJob}
                    starting={exporting && !exportJob}
                    onClose={onCancelExport}
                />
            )}

            {(recomputing || recomputeJob) && (
                <ProgressToast
                    job={recomputeJob}
                    starting={recomputing && !recomputeJob}
                    onClose={onCancelRecompute}
                    titleBuilding="Recomputing final values…"
                    titleDone="Recompute complete"
                    titleErrored="Recompute failed"
                    bottom="5rem"
                />
            )}

            {dialog && <ConfirmDialog config={dialog} onClose={() => setDialog(null)} />}

            <NoticeToast notice={notice} onClose={dismissNotice} />
        </div>
    );
}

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

function MultiSelect({ value, options, onChange, placeholder = 'All', labelOf = (option) => option }) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [open]);

    const toggle = (option) => {
        if (value.includes(option)) onChange(value.filter(selected => selected !== option));
        else onChange([...value, option]);
    };

    const clear = (e) => {
        e.stopPropagation();
        onChange([]);
    };

    const valueLabels = value.map(labelOf);
    const label = valueLabels.length === 0
        ? placeholder
        : valueLabels.length <= 2
            ? valueLabels.join(', ')
            : `${valueLabels.slice(0, 2).join(', ')} +${valueLabels.length - 2}`;

    return (
        <div ref={containerRef} style={{ position: 'relative' }}>
            <button
                type="button"
                onClick={() => setOpen(prev => !prev)}
                style={{
                    ...inputStyle,
                    fontFamily: 'inherit',
                    lineHeight: 'var(--control-lh)',
                    textAlign: 'left',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.35rem',
                    color: value.length === 0 ? 'var(--text-muted)' : 'var(--text)',
                    overflow: 'hidden',
                }}
                aria-haspopup="listbox"
                aria-expanded={open}
                title={valueLabels.join(', ')}
            >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                    {value.length > 0 && (
                        <span
                            onClick={clear}
                            role="button"
                            aria-label="Clear"
                            title="Clear"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '16px',
                                height: '16px',
                                borderRadius: '50%',
                                background: 'var(--surface-2)',
                                color: 'var(--text-muted)',
                                fontSize: '0.7rem',
                                lineHeight: 1,
                                cursor: 'pointer',
                            }}
                        >
                            ×
                        </span>
                    )}
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>▾</span>
                </span>
            </button>
            {open && (
                <div
                    role="listbox"
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        minWidth: '100%',
                        maxHeight: 280,
                        overflowY: 'auto',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        boxShadow: 'var(--shadow)',
                        zIndex: 60,
                    }}
                >
                    {options.length === 0 ? (
                        <div style={{ padding: '0.6rem 0.75rem', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                            No options
                        </div>
                    ) : options.map(option => {
                        const checked = value.includes(option);
                        return (
                            <label
                                key={option}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                    padding: '0.45rem 0.75rem',
                                    fontSize: 'var(--fs-md)',
                                    cursor: 'pointer',
                                    background: checked ? 'var(--surface-2)' : 'transparent',
                                }}
                                onMouseEnter={(e) => { if (!checked) e.currentTarget.style.background = 'var(--surface-2)'; }}
                                onMouseLeave={(e) => { if (!checked) e.currentTarget.style.background = 'transparent'; }}
                            >
                                <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggle(option)}
                                    style={{ flexShrink: 0 }}
                                />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {labelOf(option)}
                                </span>
                            </label>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

function ProgressToast({
    job, starting, onClose,
    titleBuilding = 'Working…',
    titleDone = 'Done',
    titleErrored = 'Failed',
    bottom = '1rem',
}) {
    const state = job?.state;
    const finished = !!state?.finished;
    const errored = !!(job?.error || state?.error);
    const current = state?.current || 0;
    const total = state?.total || 0;
    const percent = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
    const phaseLabel = state?.phase_label || (starting ? 'Starting…' : 'Queued, waiting for backend…');

    return (
        <div
            role="status"
            aria-live="polite"
            style={{
                position: 'fixed',
                right: '1rem',
                bottom,
                width: 'min(380px, calc(100vw - 2rem))',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                boxShadow: 'var(--shadow)',
                padding: '0.9rem 1rem',
                zIndex: 100,
            }}
        >
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: '0.5rem',
                gap: '0.5rem',
            }}>
                <strong style={{ fontSize: 'var(--fs-1)' }}>
                    {errored ? titleErrored : finished ? titleDone : titleBuilding}
                </strong>
                <button
                    type="button"
                    onClick={onClose}
                    title={errored || finished ? 'Close' : 'Hide (job continues in background)'}
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        fontSize: '1rem',
                        cursor: 'pointer',
                        lineHeight: 1,
                    }}
                >
                    ×
                </button>
            </div>

            {!errored && (
                <>
                    <div style={{
                        position: 'relative',
                        width: '100%',
                        height: '14px',
                        background: 'var(--surface-2)',
                        borderRadius: '7px',
                        overflow: 'hidden',
                        border: '1px solid var(--border)',
                        marginBottom: '0.5rem',
                    }}>
                        <div style={{
                            width: `${percent}%`,
                            height: '100%',
                            background: 'var(--progress-gradient)',
                            transition: 'width 0.4s ease',
                        }} />
                    </div>
                    <div className="muted" style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {phaseLabel}
                        </span>
                        {total > 0 && <span>{current} / {total}</span>}
                    </div>
                </>
            )}

            {errored && (
                <div style={{ color: 'var(--brand)' }}>
                    {job?.error || state?.error}
                </div>
            )}
        </div>
    );
}

function ExportProgressToast(props) {
    return (
        <ProgressToast
            {...props}
            titleBuilding="Building backup…"
            titleDone="Backup ready"
            titleErrored="Backup failed"
        />
    );
}
