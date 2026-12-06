import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api';
import usePersistentState from '../../utils/usePersistentState';
import Drawer from '../../components/Drawer';
import BackupsTab from './BackupsTab';
import OldQuestionsTab from './OldQuestionsTab';
import { VersionFeed, VersionDetail, LoadMore } from './versionParts';
import { ENTITY_LABELS, OPERATION_LABELS, SOURCE_LABELS } from './versionLabels';
import useVersionFeed from './useVersionFeed';

const TABS = [
    { id: 'changes', label: 'Changes' },
    { id: 'backups', label: 'Full backups (languages & parameters)' },
    { id: 'old_questions', label: 'Old questions archive' },
];

export default function History() {
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedTab = searchParams.get('tab');
    const [tab, setTab] = useState(TABS.some(t => t.id === requestedTab) ? requestedTab : 'changes');

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>History & Backups</h1>

            </header>

            <div style={{ display: 'flex', gap: '0.35rem', borderBottom: '1px solid var(--border)', marginBottom: '1.25rem' }}>
                {TABS.map(t => {
                    const active = tab === t.id;
                    return (
                        <button
                            key={t.id}
                            onClick={() => { setTab(t.id); setSearchParams({ tab: t.id }); }}
                            onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'var(--surface-2)'; }}
                            onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent'; }}
                            style={{
                                padding: '0.65rem 1rem',
                                cursor: 'pointer',
                                background: active ? 'var(--surface)' : 'transparent',
                                borderTop: '1px solid var(--border)',
                                borderLeft: '1px solid var(--border)',
                                borderRight: '1px solid var(--border)',
                                borderBottom: active ? '1px solid var(--surface)' : '1px solid var(--border)',
                                marginBottom: '-1px',
                                fontWeight: active ? 'var(--fw-bold)' : 'var(--fw-regular)',
                                color: active ? 'var(--text)' : 'var(--text-muted)',
                                borderRadius: '6px 6px 0 0',
                                fontSize: 'var(--fs-1)',
                                transition: 'background 0.15s ease, color 0.15s ease',
                            }}
                        >
                            {t.label}
                        </button>
                    );
                })}
            </div>

            {tab === 'changes' && <ChangesTab />}
            {tab === 'backups' && <BackupsTab />}
            {tab === 'old_questions' && <OldQuestionsTab />}
        </div>
    );
}

const MORE_FILTER_KEYS = ['entity_type', 'user_id', 'operation', 'source'];

const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const defaultFilters = () => ({ search: '', entity_type: '', user_id: '', operation: '', source: '', from: todayIso(), to: '' });

const toQueryParams = ({ from, to, ...rest }) => {
    const [oldest, newest] = from && to && to > from ? [from, to] : [to, from];
    const params = { ...rest, since: oldest, until: newest };
    return Object.fromEntries(Object.entries(params).filter(([, v]) => v));
};

function ChangesTab() {
    const [options, setOptions] = useState({ entity_types: [], sources: [], operations: [], users: [] });
    const [filters, setFilters] = usePersistentState('history:changes:dates-backwards', defaultFilters());
    const [moreOpen, setMoreOpen] = useState(() => MORE_FILTER_KEYS.some(k => filters[k]));
    const [openVersion, setOpenVersion] = useState(null);

    useEffect(() => {
        api.get('/api/admin/versions/options')
            .then(res => setOptions(res.data || { entity_types: [], sources: [], operations: [], users: [] }))
            .catch(() => {});
    }, []);

    const feed = useVersionFeed(toQueryParams(filters), { debounceMs: 300 });

    const handleFilterChange = (e) => {
        const { name, value } = e.target;
        setFilters(prev => ({ ...prev, [name]: value }));
    };

    const activeFilters = Object.entries(filters)
        .filter(([key, value]) => value && !(key === 'from' && value === todayIso())).length;

    return (
        <div>
            <div className="card" style={{ padding: 'var(--filter-card-pad, 1rem 1.25rem)', marginBottom: '1rem', border: '1px solid var(--border)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--filter-card-gap, 0.75rem)', alignItems: 'end' }}>
                    <FilterField label="Search">
                        <input
                            type="search"
                            name="search" value={filters.search} onChange={handleFilterChange}
                            placeholder="ID, author or note..."
                            style={inputStyle}
                        />
                    </FilterField>
                    <FilterField label="From">
                        <input type="date" name="from" value={filters.from} onChange={handleFilterChange} style={inputStyle} />
                    </FilterField>
                    <FilterField label="To">
                        <input type="date" name="to" value={filters.to} onChange={handleFilterChange} style={inputStyle} />
                    </FilterField>
                    {moreOpen && (
                        <>
                            <FilterField label="What">
                                <select name="entity_type" value={filters.entity_type} onChange={handleFilterChange} style={inputStyle}>
                                    <option value="">All</option>
                                    {options.entity_types.map(t => (
                                        <option key={t} value={t}>{ENTITY_LABELS[t]?.name || t}</option>
                                    ))}
                                </select>
                            </FilterField>
                            <FilterField label="Author">
                                <select name="user_id" value={filters.user_id} onChange={handleFilterChange} style={inputStyle}>
                                    <option value="">All</option>
                                    {options.users.map(u => (
                                        <option key={u.id} value={u.id}>{u.name}</option>
                                    ))}
                                </select>
                            </FilterField>
                            <FilterField label="Operation">
                                <select name="operation" value={filters.operation} onChange={handleFilterChange} style={inputStyle}>
                                    <option value="">All</option>
                                    {options.operations.map(o => (
                                        <option key={o} value={o}>{OPERATION_LABELS[o]?.label || o}</option>
                                    ))}
                                </select>
                            </FilterField>
                            <FilterField label="Source">
                                <select name="source" value={filters.source} onChange={handleFilterChange} style={inputStyle}>
                                    <option value="">All</option>
                                    {options.sources.map(s => (
                                        <option key={s} value={s}>{SOURCE_LABELS[s]?.label || s}</option>
                                    ))}
                                </select>
                            </FilterField>
                        </>
                    )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: 'var(--filter-card-actions-top, 0.85rem)', flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => setMoreOpen(o => !o)} className="btn" aria-expanded={moreOpen}>
                        {moreOpen ? 'Fewer filters' : 'More filters'}
                    </button>
                    <button type="button" onClick={() => setFilters(defaultFilters())} className="btn">Reset filters</button>
                    <div className="muted">
                        {feed.total} changes{activeFilters > 0 && ` · ${activeFilters} active filters`}
                    </div>
                </div>
            </div>

            {feed.error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{feed.error}</div>}

            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                {feed.loading && feed.items.length === 0 && <p style={{ textAlign: 'center', padding: '1rem' }}>Loading...</p>}
                {!feed.loading && feed.items.length === 0 && (
                    <p className="muted" style={{ textAlign: 'center', padding: '1rem' }}>
                        {activeFilters > 0 ? 'No change matches the filters.' : 'No change recorded.'}
                    </p>
                )}
                <VersionFeed items={feed.items} showTarget activeId={openVersion} onSelect={setOpenVersion} />
                <LoadMore feed={feed} />
            </div>

            <Drawer open={!!openVersion} onClose={() => setOpenVersion(null)} ariaLabel="Change detail">
                {openVersion && (
                    <>
                        <h2 style={{ marginTop: 0 }}>Change detail</h2>
                        <VersionDetail versionId={openVersion} onNavigate={() => setOpenVersion(null)} />
                    </>
                )}
            </Drawer>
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
