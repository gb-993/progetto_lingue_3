import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../api';
import ConfirmDialog from '../../components/ConfirmDialog';
import NoticeToast from '../../components/NoticeToast';
import usePersistentState from '../../utils/usePersistentState';
import { compareText } from '../../utils/search';

const UNASSIGNED = 'unassigned';
const KIND_LABEL = { top: 'top-family', family: 'subfamily', group: 'group' };
const KIND_PATH = { top: 'top-families', family: 'families', group: 'groups' };

const sortByName = (arr) => [...(arr || [])].sort((a, b) => compareText(a.name, b.name));

const countLabel = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const languagesLabel = (n) => countLabel(n, 'language', 'languages');

function deleteBlockReason(kind, item) {
    const parts = [];
    if (kind === 'top' && item.families.length > 0) parts.push(countLabel(item.families.length, 'subfamily', 'subfamilies'));
    if (kind === 'family' && item.groups.length > 0) parts.push(countLabel(item.groups.length, 'group', 'groups'));
    if (item.language_count > 0) parts.push(languagesLabel(item.language_count));
    return parts.length > 0 ? `Cannot delete: it still has ${parts.join(' and ')}.` : '';
}

function moveEffect(kind, parent, languageCount) {
    const langs = languagesLabel(languageCount);
    if (parent) return `${langs} will be updated to follow it.`;
    return kind === 'family'
        ? `${langs} will lose their top-family.`
        : `${langs} will lose their subfamily and top-family.`;
}

export default function Taxonomy() {
    const [tree, setTree] = useState(null);
    const [loadError, setLoadError] = useState('');

    const [selectedTopId, setSelectedTopId] = usePersistentState('taxonomy:selectedTop', null);
    const [selectedFamilyId, setSelectedFamilyId] = usePersistentState('taxonomy:selectedFamily', null);
    const [openLanguagesKey, setOpenLanguagesKey] = useState(null);
    const [highlightKey, setHighlightKey] = useState(null);
    const [search, setSearch] = useState('');

    const [modal, setModal] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [notice, setNotice] = useState(null);
    const dismissNotice = useCallback(() => setNotice(null), []);

    const fetchTree = useCallback(() => api.get('/api/admin/taxonomy/tree')
        .then(res => {
            setTree(res.data);
            setLoadError('');
        })
        .catch(err => setLoadError(getApiErrorMessage(err, 'Could not load taxonomy.'))), []);

    useEffect(() => { fetchTree(); }, [fetchTree]);

    useEffect(() => {
        if (!highlightKey) return undefined;
        const timer = setTimeout(() => setHighlightKey(null), 2500);
        return () => clearTimeout(timer);
    }, [highlightKey]);

    const allTops = useMemo(() => sortByName(tree?.top_families), [tree]);
    const orphanFamilies = useMemo(() => sortByName(tree?.orphan_families), [tree]);
    const orphanGroups = useMemo(() => sortByName(tree?.orphan_groups), [tree]);
    const allFamilies = useMemo(
        () => sortByName([...allTops.flatMap(t => t.families), ...orphanFamilies]),
        [allTops, orphanFamilies]
    );
    const allGroups = useMemo(
        () => sortByName([...allFamilies.flatMap(f => f.groups), ...orphanGroups]),
        [allFamilies, orphanGroups]
    );
    const unnormalized = tree?.unnormalized || { top_families: [], families: [], groups: [] };
    const incomplete = tree?.incomplete || { top_families: [], families: [] };

    const topSelection = selectedTopId === UNASSIGNED || allTops.some(t => t.id === selectedTopId)
        ? selectedTopId
        : (allTops[0]?.id ?? UNASSIGNED);
    const selectedTop = allTops.find(t => t.id === topSelection);
    const familiesOfSelectedTop = topSelection === UNASSIGNED ? orphanFamilies : sortByName(selectedTop?.families);
    const familySelection = familiesOfSelectedTop.some(f => f.id === selectedFamilyId) ? selectedFamilyId : null;
    const selectedFamily = familiesOfSelectedTop.find(f => f.id === familySelection);
    const groupsOfSelectedFamily = familySelection === null ? orphanGroups : sortByName(selectedFamily?.groups);

    const missingLevelRow = (label, rows, selectedId) => {
        const languages = rows.find(r => r.id === selectedId)?.languages ?? [];
        if (languages.length === 0) return null;
        const key = `${label}:${selectedId}`;
        const toggle = () => setOpenLanguagesKey(prev => (prev === key ? null : key));
        return (
            <Row
                label={<em>{label}</em>}
                languages={languages}
                languagesOpen={openLanguagesKey === key}
                onToggleLanguages={toggle}
                onClick={toggle}
                muted
            />
        );
    };

    const searchResults = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return [];
        const matches = (item) => item.name.toLowerCase().includes(query);
        const topName = (id) => allTops.find(t => t.id === id)?.name || 'Unassigned';
        return [
            ...allTops.filter(matches).map(item => ({ kind: 'top', item, where: '' })),
            ...allFamilies.filter(matches).map(item => ({ kind: 'family', item, where: topName(item.top_family_id) })),
            ...allGroups.filter(matches).map(item => {
                const family = allFamilies.find(f => f.id === item.family_id);
                return { kind: 'group', item, where: family ? `${topName(family.top_family_id)} › ${family.name}` : 'Unassigned' };
            }),
        ];
    }, [search, allTops, allFamilies, allGroups]);

    const goTo = ({ kind, item }) => {
        if (kind === 'top') {
            setSelectedTopId(item.id);
            setSelectedFamilyId(null);
        } else if (kind === 'family') {
            setSelectedTopId(item.top_family_id ?? UNASSIGNED);
            setSelectedFamilyId(item.id);
        } else {
            const family = allFamilies.find(f => f.id === item.family_id);
            if (family) setSelectedTopId(family.top_family_id ?? UNASSIGNED);
            setSelectedFamilyId(family ? family.id : null);
        }
        setHighlightKey(`${kind}:${item.id}`);
        setSearch('');
    };

    const moveItem = (kind, item, newParentId) => {
        const currentParentId = (kind === 'family' ? item.top_family_id : item.family_id) ?? null;
        if (currentParentId === newParentId) return;
        const parent = newParentId === null
            ? null
            : (kind === 'family' ? allTops : allFamilies).find(p => p.id === newParentId);
        const body = kind === 'family'
            ? { set_top_family: true, top_family_id: newParentId }
            : { set_family: true, family_id: newParentId };
        const move = () => api.patch(`/api/admin/taxonomy/${KIND_PATH[kind]}/${item.id}`, body).then(() => fetchTree());

        if (item.language_count === 0) {
            move().catch(err => setNotice({ type: 'error', text: getApiErrorMessage(err, 'Could not move.') }));
            return;
        }
        setDialog({
            title: `Move ${KIND_LABEL[kind]}?`,
            message: `Move "${item.name}" ${parent ? `under "${parent.name}"` : 'to Unassigned'}? ${moveEffect(kind, parent, item.language_count)}`,
            confirmLabel: 'Move',
            onConfirm: move,
        });
    };

    const dropOnto = (kind, parentId) => (payload) => {
        const item = (kind === 'family' ? allFamilies : allGroups).find(x => x.id === payload.id);
        if (item) moveItem(kind, item, parentId);
    };

    const askDelete = (kind, item) => setDialog({
        title: `Delete ${KIND_LABEL[kind]}?`,
        message: `Delete "${item.name}"? This cannot be undone.`,
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: () => api.delete(`/api/admin/taxonomy/${KIND_PATH[kind]}/${item.id}`).then(() => fetchTree()),
    });

    const askLinkName = (kind, row) => setDialog({
        title: `Move to "${row.similar.name}"?`,
        message: `${languagesLabel(row.language_count)} will be changed from "${row.name}" to "${row.similar.name}".`,
        confirmLabel: 'Move',
        onConfirm: () => api.post(`/api/admin/taxonomy/${KIND_PATH[kind]}/${row.similar.id}/link-name`, { name: row.name })
            .then(() => fetchTree()),
    });

    const itemRowProps = (kind, item) => {
        const key = `${kind}:${item.id}`;
        return {
            label: item.name,
            languages: item.languages,
            languagesOpen: openLanguagesKey === key,
            onToggleLanguages: () => setOpenLanguagesKey(prev => (prev === key ? null : key)),
            highlighted: highlightKey === key,
            onEdit: () => setModal({ kind, mode: 'edit', entity: item }),
            onDelete: () => askDelete(kind, item),
            deleteBlockedReason: deleteBlockReason(kind, item),
        };
    };

    if (!tree) {
        return loadError
            ? <div className="container alert alert-error">{loadError}</div>
            : <div className="container">Loading...</div>;
    }

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Taxonomy</h1>
            </header>

            {loadError && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{loadError}</div>}

            <SearchBox value={search} onChange={setSearch} results={searchResults} onPick={goTo} />

            <div className="taxonomy-columns" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 'var(--form-grid-gap, 1rem)',
                alignItems: 'start',
                marginBottom: 'var(--form-col-gap, 1.5rem)',
            }}>
                <Column
                    title="Top-Families"
                    onAdd={() => setModal({ kind: 'top', mode: 'new' })}
                    items={allTops}
                    renderItem={(tf) => (
                        <Row
                            key={tf.id}
                            {...itemRowProps('top', tf)}
                            meta={`${tf.families.length} sub`}
                            active={topSelection === tf.id}
                            onClick={() => { setSelectedTopId(tf.id); setSelectedFamilyId(null); }}
                            onDropPayload={dropOnto('family', tf.id)}
                            acceptKinds={['family']}
                        />
                    )}
                    footer={
                        <Row
                            label={<em>Unassigned subfamilies</em>}
                            meta={`${orphanFamilies.length}`}
                            muted
                            active={topSelection === UNASSIGNED}
                            onClick={() => { setSelectedTopId(UNASSIGNED); setSelectedFamilyId(null); }}
                            onDropPayload={dropOnto('family', null)}
                            acceptKinds={['family']}
                        />
                    }
                />

                <Column
                    title={topSelection === UNASSIGNED
                        ? 'Unassigned Subfamilies'
                        : `Subfamilies of "${selectedTop?.name || ''}"`}
                    onAdd={() => setModal({
                        kind: 'family', mode: 'new',
                        defaultTop: topSelection === UNASSIGNED ? null : topSelection,
                    })}
                    items={familiesOfSelectedTop}
                    emptyText={topSelection === UNASSIGNED
                        ? 'No unassigned subfamilies.'
                        : 'No subfamilies under this top-family yet.'}
                    renderItem={(f) => (
                        <Row
                            key={f.id}
                            {...itemRowProps('family', f)}
                            meta={`${f.groups.length} grp`}
                            active={familySelection === f.id}
                            onClick={() => setSelectedFamilyId(f.id)}
                            dragKind="family"
                            dragId={f.id}
                            onDropPayload={dropOnto('group', f.id)}
                            acceptKinds={['group']}
                        />
                    )}
                    footer={
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <Row
                                label={<em>Unassigned groups</em>}
                                meta={`${orphanGroups.length}`}
                                muted
                                active={familySelection === null}
                                onClick={() => setSelectedFamilyId(null)}
                                onDropPayload={dropOnto('group', null)}
                                acceptKinds={['group']}
                            />
                            {missingLevelRow('Languages without subfamily', incomplete.top_families, topSelection)}
                        </div>
                    }
                />

                <Column
                    title={familySelection === null
                        ? 'Unassigned Groups'
                        : `Groups of "${selectedFamily?.name || ''}"`}
                    onAdd={() => setModal({
                        kind: 'group', mode: 'new',
                        defaultFamily: familySelection,
                    })}
                    items={groupsOfSelectedFamily}
                    emptyText={familySelection === null
                        ? 'No unassigned groups.'
                        : 'No groups under this subfamily yet.'}
                    renderItem={(g) => {
                        const rowProps = itemRowProps('group', g);
                        return (
                            <Row
                                key={g.id}
                                {...rowProps}
                                onClick={g.languages.length > 0 ? rowProps.onToggleLanguages : undefined}
                                dragKind="group"
                                dragId={g.id}
                            />
                        );
                    }}
                    footer={missingLevelRow('Languages without group', incomplete.families, familySelection)}
                />
            </div>

            <UnnormalizedSection
                data={unnormalized}
                openKey={openLanguagesKey}
                onToggleLanguages={(key) => setOpenLanguagesKey(prev => (prev === key ? null : key))}
                onCreate={(kind, row) => setModal({ kind, mode: 'new', defaultName: row.name })}
                onLink={askLinkName}
            />

            {modal && (
                <EntityModal
                    modal={modal}
                    allTops={allTops}
                    allFamilies={allFamilies}
                    unnormalized={unnormalized}
                    onClose={() => setModal(null)}
                    onSaved={() => { setModal(null); fetchTree(); }}
                />
            )}

            {dialog && <ConfirmDialog config={dialog} onClose={() => setDialog(null)} />}
            <NoticeToast notice={notice} onClose={dismissNotice} />
        </div>
    );
}

function SearchBox({ value, onChange, results, onPick }) {
    const hasQuery = value.trim() !== '';

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && results.length > 0) {
            e.preventDefault();
            onPick(results[0]);
        }
        if (e.key === 'Escape') onChange('');
    };

    return (
        <div className="card" style={{ padding: '0.6rem 0.75rem', marginBottom: 'var(--form-grid-gap, 1rem)' }}>
            <input
                type="search"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search top-families, subfamilies and groups…"
                aria-label="Search taxonomy"
                style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)' }}
            />
            {hasQuery && results.length === 0 && (
                <p className="muted" style={{ margin: '0.5rem 0 0 0' }}>No matches.</p>
            )}
            {hasQuery && results.length > 0 && (
                <ul style={{
                    listStyle: 'none', margin: '0.5rem 0 0 0', padding: 0,
                    display: 'flex', flexDirection: 'column', gap: '0.2rem',
                    maxHeight: '240px', overflowY: 'auto',
                }}>
                    {results.map(r => (
                        <li key={`${r.kind}:${r.item.id}`}>
                            <button
                                type="button"
                                className="btn"
                                onClick={() => onPick(r)}
                                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', textAlign: 'left' }}
                            >
                                <strong>{r.item.name}</strong>
                                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                                    {KIND_LABEL[r.kind]}{r.where ? ` · ${r.where}` : ''}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function Column({ title, onAdd, items, renderItem, footer, emptyText }) {
    return (
        <div className="card" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div>
                    <h3 style={{ margin: 0, fontSize: 'var(--fs-1)' }}>{title}</h3>
                </div>
                <button className="btn btn--primary" onClick={onAdd} title="Add">+ New</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', minHeight: '60px' }}>
                {(!items || items.length === 0) ? (
                    <p className="muted" style={{ margin: 0, padding: '0.5rem 0.25rem' }}>
                        {emptyText || 'Nothing here.'}
                    </p>
                ) : (
                    items.map(renderItem)
                )}
            </div>
            {footer && (
                <div style={{ marginTop: '0.8rem' }}>
                    {footer}
                </div>
            )}
        </div>
    );
}

function Row({
    label, meta, languages, languagesOpen, onToggleLanguages, onClick, onEdit, onDelete, deleteBlockedReason,
    note, actions, active, highlighted, muted, dragKind, dragId, onDropPayload, acceptKinds,
}) {
    const [isDragOver, setIsDragOver] = useState(false);
    const rowRef = useRef(null);

    const draggable = !!dragKind && dragId !== undefined;
    const dropTarget = !!onDropPayload;
    const languageCount = languages?.length ?? 0;

    useEffect(() => {
        if (highlighted) rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [highlighted]);

    const handleDragStart = (e) => {
        if (!draggable) return;
        e.dataTransfer.setData('application/x-taxonomy', JSON.stringify({ kind: dragKind, id: dragId }));
        e.dataTransfer.effectAllowed = 'move';
        try { e.currentTarget.style.opacity = '0.4'; } catch { /* noop */ }
    };
    const handleDragEnd = (e) => {
        try { e.currentTarget.style.opacity = '1'; } catch { /* noop */ }
        setIsDragOver(false);
    };
    const handleDragOver = (e) => {
        if (!dropTarget) return;
        const types = e.dataTransfer.types;
        if (types && Array.from(types).includes('application/x-taxonomy')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setIsDragOver(true);
        }
    };
    const handleDragLeave = () => setIsDragOver(false);
    const handleDrop = (e) => {
        if (!dropTarget) return;
        e.preventDefault();
        setIsDragOver(false);
        try {
            const payload = JSON.parse(e.dataTransfer.getData('application/x-taxonomy'));
            if (acceptKinds && !acceptKinds.includes(payload.kind)) return;
            if (payload.id === dragId && payload.kind === dragKind) return;
            onDropPayload(payload);
        } catch { /* noop */ }
    };

    const toggleLanguages = (e) => {
        e.stopPropagation();
        onToggleLanguages();
    };

    return (
        <div
            ref={rowRef}
            onClick={onClick}
            draggable={draggable}
            onDragStart={draggable ? handleDragStart : undefined}
            onDragEnd={draggable ? handleDragEnd : undefined}
            onDragOver={dropTarget ? handleDragOver : undefined}
            onDragLeave={dropTarget ? handleDragLeave : undefined}
            onDrop={dropTarget ? handleDrop : undefined}
            style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
                padding: '0.4rem 0.5rem',
                border: isDragOver
                    ? '2px dashed var(--focus)'
                    : (active || highlighted) ? '1px solid var(--brand)' : '1px solid var(--border)',
                background: isDragOver
                    ? 'color-mix(in oklab, var(--focus) 15%, transparent)'
                    : active ? 'color-mix(in oklab, var(--focus) 8%, transparent)' : 'transparent',
                boxShadow: highlighted ? '0 0 0 3px color-mix(in oklab, var(--focus) 35%, transparent)' : 'none',
                transition: 'box-shadow 0.3s',
                borderRadius: '5px',
                cursor: onClick ? (draggable ? 'grab' : 'pointer') : (draggable ? 'grab' : 'default'),
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontWeight: 'var(--fw-semibold)', fontSize: 'var(--fs-md)', color: muted ? 'var(--text-muted)' : 'inherit' }}>
                    {draggable && <span style={{ color: 'var(--text-muted)', marginRight: '0.3rem', userSelect: 'none' }}>⋮⋮</span>}
                    {label}
                </span>
                <span className="muted" style={{ fontSize: 'var(--fs-sm)', whiteSpace: 'nowrap' }}>
                    {meta}
                    {languages && meta && ' · '}
                    {languages && (languageCount > 0 ? (
                        <button
                            type="button"
                            onClick={toggleLanguages}
                            title={languagesOpen ? 'Hide languages' : 'Show languages'}
                            style={{
                                background: 'none', border: 'none', padding: 0, font: 'inherit',
                                color: 'var(--link)', cursor: 'pointer', textDecoration: 'underline',
                            }}
                        >
                            {languageCount} lang {languagesOpen ? '▾' : '▸'}
                        </button>
                    ) : '0 lang')}
                </span>
            </div>
            {(note || actions || onEdit || onDelete) && (
                <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', justifyContent: 'flex-end' }}
                >
                    {note && <span className="muted" style={{ fontSize: 'var(--fs-sm)', marginRight: 'auto' }}>{note}</span>}
                    {actions}
                    {onEdit && <button className="btn" onClick={onEdit} style={{ fontSize: 'var(--fs-sm)' }}>Edit</button>}
                    {onDelete && (
                        <span title={deleteBlockedReason || undefined}>
                            <button
                                className="btn btn--danger"
                                onClick={onDelete}
                                disabled={!!deleteBlockedReason}
                                style={{ fontSize: 'var(--fs-sm)', color: 'var(--brand)' }}
                            >
                                Delete
                            </button>
                        </span>
                    )}
                </div>
            )}
            {languagesOpen && languageCount > 0 && <LanguageList languages={languages} />}
        </div>
    );
}

function LanguageList({ languages }) {
    return (
        <ul
            onClick={(e) => e.stopPropagation()}
            style={{
                listStyle: 'none', margin: '0.5rem 0 0 0', padding: 0,
                display: 'flex', flexDirection: 'column', gap: '0.15rem',
                maxHeight: '220px', overflowY: 'auto',
            }}
        >
            {languages.map(l => (
                <li key={l.id} style={{
                    display: 'flex', justifyContent: 'space-between',
                    gap: '0.5rem', fontSize: 'var(--fs-md)', padding: '0.1rem 0.2rem',
                }}>
                    <Link to={`/languages/${l.id}/edit`} draggable={false}>{l.name_full}</Link>
                    {l.isocode && (
                        <span className="muted" style={{ fontSize: 'var(--fs-sm)', whiteSpace: 'nowrap' }}>
                            {l.isocode}
                        </span>
                    )}
                </li>
            ))}
        </ul>
    );
}

function UnnormalizedSection({ data, openKey, onToggleLanguages, onCreate, onLink }) {
    const totalUnnorm = data.top_families.length + data.families.length + data.groups.length;
    const groupProps = { openKey, onToggleLanguages, onCreate, onLink };

    if (totalUnnorm === 0) return null;

    return (
        <div className="card" style={{ padding: '0.75rem 1rem' }}>
            <h3 style={{ margin: '0 0 0.4rem 0', fontSize: 'var(--fs-1)' }}>To assign ({totalUnnorm})</h3>
            <p className="muted" style={{ marginTop: 0 }}>
                Languages with these names appear in no box above.
            </p>

            <UnnormGroup title="Top-Families" kind="top" rows={data.top_families} {...groupProps} />
            <UnnormGroup title="Subfamilies" kind="family" rows={data.families} {...groupProps} />
            <UnnormGroup title="Groups" kind="group" rows={data.groups} {...groupProps} />
        </div>
    );
}

function UnnormGroup({ title, kind, rows, openKey, onToggleLanguages, onCreate, onLink }) {
    if (!rows || rows.length === 0) return null;
    const kindLabel = KIND_LABEL[kind];
    return (
        <div style={{ marginTop: '0.6rem' }}>
            <div className="admin-label" style={{ marginBottom: '0.25rem' }}>{title} ({rows.length})</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.4rem' }}>
                {rows.map(r => {
                    const key = `unassigned-name:${kind}:${r.name}`;
                    return (
                        <Row
                            key={r.name}
                            label={r.name}
                            languages={r.languages}
                            languagesOpen={openKey === key}
                            onToggleLanguages={() => onToggleLanguages(key)}
                            note={r.similar
                                ? `Probably a typo of "${r.similar.name}"`
                                : `${kindLabel[0].toUpperCase()}${kindLabel.slice(1)} never created`}
                            actions={r.similar ? (
                                <button className="btn" onClick={() => onLink(kind, r)} style={{ fontSize: 'var(--fs-sm)' }}>
                                    Move to &quot;{r.similar.name}&quot;
                                </button>
                            ) : (
                                <button className="btn" onClick={() => onCreate(kind, r)} style={{ fontSize: 'var(--fs-sm)' }}>
                                    Create {kindLabel}
                                </button>
                            )}
                        />
                    );
                })}
            </div>
        </div>
    );
}

function EntityModal({ modal, allTops, allFamilies, unnormalized, onClose, onSaved }) {
    const isEdit = modal.mode === 'edit';
    const e = modal.entity;
    const parentField = modal.kind === 'family' ? 'top_family_id' : modal.kind === 'group' ? 'family_id' : null;
    const originalParentId = isEdit && parentField ? (e[parentField] ?? '') : '';

    const [name, setName] = useState(isEdit ? e.name : (modal.defaultName ?? ''));
    const [parentId, setParentId] = useState(() => {
        if (!parentField) return '';
        if (isEdit) return originalParentId;
        return (modal.kind === 'family' ? modal.defaultTop : modal.defaultFamily) ?? '';
    });
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState('');

    const title = `${isEdit ? 'Edit' : 'New'} ${KIND_LABEL[modal.kind]}`;
    const trimmedName = name.trim();

    const parentOptions = modal.kind === 'family'
        ? [{ value: '', label: '— Unassigned —' }, ...allTops.map(t => ({ value: t.id, label: t.name }))]
        : modal.kind === 'group'
            ? [{ value: '', label: '— Unassigned —' }, ...allFamilies.map(f => ({ value: f.id, label: f.name }))]
            : [];

    const pendingNames = modal.kind === 'top' ? unnormalized.top_families
        : modal.kind === 'family' ? unnormalized.families
            : unnormalized.groups;
    const willChangeLanguages = isEdit && (trimmedName !== e.name || String(parentId) !== String(originalParentId));
    const linkedCount = isEdit ? 0 : (pendingNames.find(r => r.name === trimmedName)?.language_count ?? 0);
    const impact = willChangeLanguages && e.language_count > 0
        ? `${languagesLabel(e.language_count)} will be updated.`
        : linkedCount > 0
            ? `${languagesLabel(linkedCount)} already use this name and will be linked to it.`
            : '';

    const handleSave = async (ev) => {
        ev.preventDefault();
        setSaving(true);
        setErr('');
        try {
            const body = { name: trimmedName };
            if (parentField) {
                body[parentField] = parentId === '' ? null : Number(parentId);
                if (isEdit) body[modal.kind === 'family' ? 'set_top_family' : 'set_family'] = true;
            }
            if (isEdit) {
                await api.patch(`/api/admin/taxonomy/${KIND_PATH[modal.kind]}/${e.id}`, body);
            } else {
                await api.post(`/api/admin/taxonomy/${KIND_PATH[modal.kind]}`, body);
            }
            onSaved();
        } catch (e2) {
            setErr(getApiErrorMessage(e2, 'Could not save.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={modalOverlayStyle}>
            <div className="card" style={{ width: '420px', maxWidth: '92vw' }}>
                <h3 style={{ marginTop: 0 }}>{title}</h3>
                <form onSubmit={handleSave}>
                    <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                        <label style={{ fontWeight: 'var(--fw-bold)', display: 'block', marginBottom: '0.3rem' }}>Name</label>
                        <input
                            type="text"
                            autoFocus
                            value={name}
                            onChange={(ev) => setName(ev.target.value)}
                            required
                            maxLength={255}
                            style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)' }}
                        />
                    </div>

                    {parentField && (
                        <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                            <label style={{ fontWeight: 'var(--fw-bold)', display: 'block', marginBottom: '0.3rem' }}>
                                {modal.kind === 'family' ? 'Top-Family' : 'Subfamily'}
                            </label>
                            <select
                                value={parentId}
                                onChange={(ev) => setParentId(ev.target.value)}
                                style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)' }}
                            >
                                {parentOptions.map(o => (
                                    <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {impact && <p className="muted" style={{ margin: '0 0 0.75rem 0' }}>{impact}</p>}

                    {err && <div className="alert alert-error" style={{ marginBottom: '0.75rem' }}>{err}</div>}

                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
                        <button type="submit" className="btn btn--primary" disabled={saving || trimmedName === ''}>
                            {saving ? 'Saving...' : 'Save'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

const modalOverlayStyle = {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
    display: 'flex', justifyContent: 'center', alignItems: 'center',
};
