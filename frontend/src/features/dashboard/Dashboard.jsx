import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { NoticeIcon, UncertainMark } from '../../components/Notice';
import { MenuButton } from '../../components/ActionsMenu';
import { needsWorkLabels, firstNeedsWorkSection } from '../parameters/needsWork';
import { formatBackendDate, parseBackendDate } from '../../utils/dateFormat';

// Asse B (review): senza colori
const STATUS_BADGE = {
    draft: { label: 'Draft', cls: '' },
    submitted: { label: 'Under review', cls: '' },
    validated: { label: 'Validated', cls: '' },
};

function StatusBadge({ status }) {
    const meta = STATUS_BADGE[status] || STATUS_BADGE.draft;
    return (
        <span className={`status ${meta.cls}`} style={{ fontSize: '0.72rem', padding: '0.1rem 0.5rem' }}>
            {meta.label}
        </span>
    );
}

// Asse A (completamento): colori dei quadratini
const COMPLETION_BAR = {
    empty: { label: 'Empty', color: 'var(--warn)' },
    incomplete: { label: 'Incomplete', color: 'var(--warn)' },
    complete: { label: 'Complete', color: 'var(--ok)' },
};

const completionMeta = (completion) => COMPLETION_BAR[completion] || COMPLETION_BAR.empty;

const fmtDateShort = (iso) => iso ? new Date(iso).toLocaleDateString() : '—';

const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const AGO_STEPS = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];

function fmtAgo(iso) {
    const date = parseBackendDate(iso);
    if (!date) return '—';
    const seconds = (date.getTime() - Date.now()) / 1000;
    const [unit, size] = AGO_STEPS.find(([, step]) => Math.abs(seconds) >= step) || ['minute', 60];
    return RELATIVE.format(Math.round(seconds / size), unit);
}

export default function Dashboard() {
    const { user } = useAuth();
    const role = user?.role;
    const name = user?.name || '';

    return (
        <>
            <header className="dashboard-hero">
                <h1 style={{ margin: 0 }}>Welcome, {name}</h1>
            </header>

            {role === 'admin' ? <AdminDashboard /> : <UserDashboard />}
        </>
    );
}

const WIDGETS = [
    { key: 'to-fix', label: 'To fix' },
    { key: 'last-worked-on', label: 'Last worked on' },
    { key: 'team-activity', label: 'Team activity' },
    { key: 'awaiting-review', label: 'Awaiting Review' },
    { key: 'languages-by-status', label: 'Languages by Status' },
    { key: 'languages-progress', label: 'Languages' },
    { key: 'parameters-progress', label: 'Parameters' },
    { key: 'latest-changes', label: 'Latest Changes' },
];
const LATEST_CHANGES = 'latest-changes';
const TALL_WIDGETS = [LATEST_CHANGES];
const WIDGET_KEYS = WIDGETS.map(w => w.key);
const DEFAULT_LAYOUT = {
    positions: {
        'last-worked-on': [1, 1],
        'to-fix': [1, 2],
        [LATEST_CHANGES]: [2, 1],
        'languages-progress': [1, 3],
        'parameters-progress': [2, 3],
        'team-activity': [1, 4],
        'awaiting-review': [2, 4],
        'languages-by-status': [1, 5],
    },
};
const WIDGETS_STORAGE_KEY = 'pcm-dashboard-widgets';
const GRID_COLUMNS = 2;
const EDIT_EXTRA_ROWS = 2;

const slotsOf = (key) => (TALL_WIDGETS.includes(key) ? 2 : 1);
const cellsOf = (key, [column, row], span = slotsOf(key)) => Array.from({ length: span }, (_, i) => [column, row + i]);
const cellId = ([column, row]) => `${column}:${row}`;

function occupancy(positions) {
    const taken = {};
    Object.entries(positions).forEach(([key, cell]) => cellsOf(key, cell).forEach(c => { taken[cellId(c)] = key; }));
    return taken;
}

function positionsFromColumns(columns) {
    const positions = {};
    const seen = new Set();
    columns.forEach((column, columnIndex) => {
        let row = 1;
        column.filter(key => WIDGET_KEYS.includes(key) && !seen.has(key)).forEach(key => {
            seen.add(key);
            positions[key] = [columnIndex + 1, row];
            row += slotsOf(key);
        });
    });
    return positions;
}

function cleanPositions(saved) {
    const positions = {};
    Object.entries(saved).forEach(([key, cell]) => {
        const [column, row] = Array.isArray(cell) ? cell : [];
        if (!WIDGET_KEYS.includes(key) || ![1, 2].includes(column) || !(row >= 1)) return;
        const taken = occupancy(positions);
        if (cellsOf(key, [column, row]).some(c => taken[cellId(c)])) return;
        positions[key] = [column, Math.floor(row)];
    });
    return positions;
}

function readSavedLayout() {
    try {
        const saved = JSON.parse(localStorage.getItem(WIDGETS_STORAGE_KEY));
        if (saved?.positions && typeof saved.positions === 'object') return { positions: cleanPositions(saved.positions) };
        if (Array.isArray(saved?.columns)) return { positions: positionsFromColumns(saved.columns) };
        const selected = Array.isArray(saved) ? saved : saved?.selected;
        if (!Array.isArray(selected)) return DEFAULT_LAYOUT;
        const order = Array.isArray(saved?.order) ? saved.order : WIDGET_KEYS;
        const visible = order.filter(key => selected.includes(key));
        return { positions: positionsFromColumns([visible.filter((_, i) => i % 2 === 0), visible.filter((_, i) => i % 2 === 1)]) };
    } catch {
        return DEFAULT_LAYOUT;
    }
}

function moveTo(positions, dragged, cell) {
    const newCells = cellsOf(dragged, cell);
    const taken = occupancy(positions);
    const displaced = [...new Set(newCells.map(c => taken[cellId(c)]).filter(key => key && key !== dragged))];
    const tall = displaced.find(key => TALL_WIDGETS.includes(key));
    if (tall) return moveTo(positions, tall, positions[dragged]);
    const freed = cellsOf(dragged, positions[dragged]).filter(c => !newCells.some(n => cellId(n) === cellId(c)));
    const next = { ...positions, [dragged]: cell };
    displaced
        .sort((a, b) => positions[a][1] - positions[b][1])
        .forEach((key, i) => { next[key] = freed[i]; });
    return next;
}

function firstFreeCell(positions, key) {
    const taken = occupancy(positions);
    for (let row = 1; ; row += 1) {
        for (let column = 1; column <= GRID_COLUMNS; column += 1) {
            if (cellsOf(key, [column, row]).every(c => !taken[cellId(c)])) return [column, row];
        }
    }
}

function usedRows(positions) {
    return Object.entries(positions).reduce((max, [key, [, row]]) => Math.max(max, row + slotsOf(key) - 1), 0);
}

function freeCells(positions) {
    const taken = occupancy(positions);
    const cells = [];
    for (let row = 1; row <= usedRows(positions) + EDIT_EXTRA_ROWS; row += 1) {
        for (let column = 1; column <= GRID_COLUMNS; column += 1) {
            if (!taken[cellId([column, row])]) cells.push([column, row]);
        }
    }
    return cells;
}

function withExpansion(positions, expanded) {
    const bottomOf = {};
    return Object.entries(positions)
        .sort(([, a], [, b]) => a[1] - b[1] || a[0] - b[0])
        .map(([key, [column, row]]) => {
            const span = slotsOf(key) + (expanded.has(key) ? 1 : 0);
            const placedRow = Math.max(row, (bottomOf[column] || 0) + 1);
            bottomOf[column] = placedRow + span - 1;
            return { key, column, row: placedRow, span };
        });
}

const PanelContext = createContext(null);
const SELF_EXPANDING_WIDGETS = ['to-fix'];
const SCROLLING_WIDGETS = ['languages-progress', 'parameters-progress'];

const labelOf = (key) => WIDGETS.find(w => w.key === key).label;

function EmptySlot({ column, row, active, onDragOver, onDrop }) {
    return (
        <div
            className={`dashboard-empty-slot${active ? ' is-drop-target' : ''}`}
            style={{ '--col': column, '--row': row, '--span': 1 }}
            onDragOver={(e) => {
                e.preventDefault();
                onDragOver();
            }}
            onDrop={(e) => {
                e.preventDefault();
                onDrop();
            }}
        />
    );
}

function EditablePanel({ placement, editing, expanded, onExpand, dragging, dropTarget, onDragStart, onDragOver, onDrop, onRemove, children }) {
    const { key: panelKey, column, row, span } = placement;
    const panelRef = useRef(null);
    const [overflowing, setOverflowing] = useState(false);
    const scrolling = SCROLLING_WIDGETS.includes(panelKey);
    const ownToggle = scrolling || SELF_EXPANDING_WIDGETS.includes(panelKey);

    useEffect(() => {
        const list = panelRef.current?.querySelector('.counter-list');
        if (!list || ownToggle) return undefined;
        const check = () => setOverflowing(list.scrollHeight > list.clientHeight + 1);
        const resize = new ResizeObserver(check);
        const watchChildren = () => [...list.children].forEach(child => resize.observe(child));
        resize.observe(list);
        watchChildren();
        const mutation = new MutationObserver(() => {
            watchChildren();
            check();
        });
        mutation.observe(list, { childList: true, subtree: true });
        return () => {
            resize.disconnect();
            mutation.disconnect();
        };
    }, [ownToggle]);

    const showToggle = !editing && !ownToggle && (expanded || overflowing);
    const classes = ['dashboard-panel'];
    if (scrolling || expanded) classes.push('is-scrollable');
    if (showToggle) classes.push('has-toggle');
    if (editing) classes.push('is-editing');
    if (dragging === panelKey) classes.push('is-dragging');
    if (dropTarget === panelKey && dragging !== panelKey) classes.push('is-drop-target');
    return (
        <div
            ref={panelRef}
            className={classes.join(' ')}
            style={{ '--col': column, '--row': row, '--span': span }}
            draggable={editing}
            onDragStart={editing ? (e) => {
                e.dataTransfer.setData('text/plain', panelKey);
                onDragStart(panelKey);
            } : undefined}
            onDragOver={editing ? (e) => {
                e.preventDefault();
                onDragOver(panelKey);
            } : undefined}
            onDrop={editing ? (e) => {
                e.preventDefault();
                onDrop(panelKey);
            } : undefined}
        >
            {editing && (
                <div className="dashboard-panel__tools">
                    <span className="dashboard-panel__handle" title="Drag to move" aria-hidden="true">⋮⋮</span>
                    <button type="button" className="dashboard-panel__remove" onClick={() => onRemove(panelKey)} title={`Remove ${labelOf(panelKey)}`} aria-label={`Remove ${labelOf(panelKey)}`}>×</button>
                </div>
            )}
            <PanelContext.Provider value={{ expand: () => onExpand(panelKey, true), collapse: () => onExpand(panelKey, false) }}>
                {children}
            </PanelContext.Provider>
            {showToggle && (
                <button type="button" className="dashboard-panel__more" onClick={() => onExpand(panelKey, !expanded)}>
                    {expanded ? 'Show less' : 'Show more'}
                </button>
            )}
        </div>
    );
}

function AdminDashboard() {
    const [layout, setLayout] = useState(readSavedLayout);
    const [editing, setEditing] = useState(false);
    const [dragging, setDragging] = useState(null);
    const [dropTarget, setDropTarget] = useState(null);
    const [expandedPanels, setExpandedPanels] = useState(() => new Set());

    useEffect(() => {
        if (!dragging) return undefined;
        const stop = () => {
            setDragging(null);
            setDropTarget(null);
        };
        const events = ['dragend', 'drop', 'mousemove'];
        events.forEach(type => window.addEventListener(type, stop));
        return () => events.forEach(type => window.removeEventListener(type, stop));
    }, [dragging]);
    const changeLayout = (next) => {
        localStorage.setItem(WIDGETS_STORAGE_KEY, JSON.stringify(next));
        setLayout(next);
    };
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        api.get('/api/admin/dashboard')
            .then(res => setData(res.data))
            .catch(err => setError(err.response?.data?.detail || 'Error loading the dashboard.'))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="container">Loading...</div>;
    if (error) return <div className="container alert alert-error">{error}</div>;
    if (!data) return null;

    const { to_fix, last_worked_on, team_activity, to_review, languages_progress, parameters_progress, languages_by_status, stats, recent_changes } = data;
    const cards = {
        'to-fix': <ToFixCard key="to-fix" data={to_fix} />,
        [LATEST_CHANGES]: <LatestChangesCard key={LATEST_CHANGES} items={recent_changes} />,
        'last-worked-on': <LastWorkedOnCard key="last-worked-on" items={last_worked_on} />,
        'team-activity': <TeamActivityCard key="team-activity" people={team_activity} />,
        'awaiting-review': <PendingApprovalsCard key="awaiting-review" items={to_review} />,
        'languages-by-status': (
            <LanguagesByStatusCard key="languages-by-status" byStatus={stats.by_status} byStatusList={languages_by_status} />
        ),
        'languages-progress': (
            <ProgressCard key="languages-progress" title="Languages" rows={languages_progress.map(l => ({
                id: l.id, shown: l.name_full, name: `${l.name_full} (${l.id})`, to: `/languages/${l.id}/data`,
                label: `${l.complete_params}/${l.total_params}`, pct: l.progress_pct,
                completion: l.completion, forced: l.completion_forced,
                who: l.assigned, when: l.last_change,
            }))} />
        ),
        'parameters-progress': (
            <ProgressCard key="parameters-progress" title="Parameters" rows={parameters_progress.map(p => ({
                id: p.id, shown: p.id, name: `${p.id} – ${p.name}`, to: `/parameters/${p.id}/data`,
                label: `${p.complete_languages}/${p.total_languages}`, pct: p.progress_pct, completion: p.completion,
                who: p.assigned, when: p.last_change,
            }))} />
        ),
    };
    const { positions } = layout;
    const dropOn = (cell) => {
        if (dragging) changeLayout({ positions: moveTo(positions, dragging, cell) });
    };
    const panelProps = {
        editing,
        dragging,
        dropTarget,
        onDragStart: setDragging,
        onDragOver: setDropTarget,
        onDrop: (target) => { if (target !== dragging) dropOn(positions[target]); },
        onRemove: (key) => {
            const next = { ...positions };
            delete next[key];
            changeLayout({ positions: next });
        },
    };
    const onExpand = (key, open) => setExpandedPanels(prev => {
        const next = new Set(prev);
        if (open) next.add(key);
        else next.delete(key);
        return next;
    });
    const panels = withExpansion(positions, editing ? new Set() : expandedPanels).map(placement => (
        <EditablePanel
            key={placement.key}
            placement={placement}
            expanded={!editing && expandedPanels.has(placement.key)}
            onExpand={onExpand}
            {...panelProps}
        >
            {cards[placement.key]}
        </EditablePanel>
    ));
    const emptySlots = editing ? freeCells(positions).map(([column, row]) => {
        const id = cellId([column, row]);
        return (
            <EmptySlot
                key={id}
                column={column}
                row={row}
                active={dropTarget === id}
                onDragOver={() => setDropTarget(id)}
                onDrop={() => dropOn([column, row])}
            />
        );
    }) : null;

    return (
        <>
            <div className="dashboard-toolbar">
                {editing ? (
                    <>
                        <MenuButton label="Panels">
                            {WIDGETS.map(({ key, label }) => (
                                <label key={key} className="panel-toggle">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(positions[key])}
                                        onChange={() => (positions[key]
                                            ? panelProps.onRemove(key)
                                            : changeLayout({ positions: { ...positions, [key]: firstFreeCell(positions, key) } }))}
                                    />
                                    {label}
                                </label>
                            ))}
                        </MenuButton>
                        <button type="button" className="btn btn--small" onClick={() => changeLayout(DEFAULT_LAYOUT)}>Reset</button>
                        <button type="button" className="btn btn--primary btn--small" onClick={() => setEditing(false)}>Done</button>
                    </>
                ) : (
                    <button type="button" className="btn btn--small" onClick={() => setEditing(true)}>Edit dashboard</button>
                )}
            </div>
            <div className="dashboard-grid-admin">{panels}{emptySlots}</div>
        </>
    );
}

function PendingApprovalsCard({ items }) {
    return (
        <div className="card counter-card">
            <h3 className="admin-label">Awaiting Review</h3>
            {items.length > 0 ? (
                <div className="counter-list" style={{ marginTop: '0.3rem' }}>
                    {items.map(l => (
                        <Link key={l.id} to={`/languages/${l.id}/data`} className="worked-row hover-row">
                            <span className="row-main" style={{ fontWeight: 600 }}>→ Review {l.name_full}</span>
                            <span className="muted" title={formatBackendDate(l.submitted_at)}>
                                {l.assigned_user?.name || '—'} · {fmtAgo(l.submitted_at)}
                            </span>
                        </Link>
                    ))}
                </div>
            ) : (
                <p className="muted small" style={{ margin: '0.15rem 0 0' }}>No waiting reviews.</p>
            )}
        </div>
    );
}

function LanguagesByStatusCard({ byStatus, byStatusList }) {
    const safe = byStatus || {};
    const lists = byStatusList || {};
    const [expanded, setExpanded] = useState(null);

    const cells = [
        { key: 'draft', label: 'Draft', color: 'var(--text-muted)' },
        { key: 'submitted', label: 'Under review', color: 'var(--brand)' },
        { key: 'validated', label: 'Validated', color: 'var(--text)' },
    ];

    const toggle = (key) => setExpanded(prev => (prev === key ? null : key));
    const expandedCell = cells.find(c => c.key === expanded);
    const expandedList = expanded ? (lists[expanded] || []) : [];

    return (
        <div className="card counter-card">
            <h3 className="admin-label">Languages by Status</h3>
            <div className="counter-list">
                <div className="status-grid">
                    {cells.map(c => {
                        const isActive = expanded === c.key;
                        return (
                            <button
                                key={c.key}
                                type="button"
                                onClick={() => toggle(c.key)}
                                className={`status-cell${isActive ? ' is-active' : ''}`}
                                title={`Show ${c.label.toLowerCase()} languages`}
                            >
                                <div className="status-num" style={{ color: c.color }}>
                                    {safe[c.key] || 0}
                                </div>
                                <div className="status-lab">{c.label}</div>
                            </button>
                        );
                    })}
                </div>

                {expanded && (
                    <div style={{
                        marginTop: '0.4rem',
                        border: '1px solid var(--border)',
                        borderRadius: '5px',
                        background: 'var(--surface)',
                        color: 'var(--text)',
                    }}>
                        <div style={{
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            padding: '0.25rem 0.5rem', borderBottom: '1px solid var(--border)',
                            fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)',
                        }}>
                            <span>{expandedCell?.label} ({expandedList.length})</span>
                            <button
                                type="button"
                                onClick={() => setExpanded(null)}
                                style={{
                                    background: 'none', border: 'none', cursor: 'pointer',
                                    color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1, padding: '0 0.2rem',
                                }}
                                title="Close"
                                aria-label="Close"
                            >
                                ×
                            </button>
                        </div>
                        {expandedList.length === 0 ? (
                            <p className="muted small" style={{ margin: 0, padding: '0.4rem 0.5rem' }}>
                                No languages with this status.
                            </p>
                        ) : (
                            <div style={{ padding: '0.2rem 0.5rem' }}>
                                {expandedList.map(l => (
                                    <Link key={l.id} to={`/languages/${l.id}/data`} title={l.name_full} className="hover-row" style={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                        fontSize: '0.78rem', paddingBlock: '0.15rem',
                                    }}>
                                        <span className="row-main">{l.name_full}</span>
                                        <span className="muted" style={{ fontSize: '0.7rem' }}>{l.id}</span>
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

const WORKED_ON_DATE = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };

function workedOnLink(item) {
    if (item.kind === 'block') {
        return {
            label: `${item.language_id} · ${item.parameter_id}`,
            to: `/languages/${item.language_id}/data?param=${encodeURIComponent(item.parameter_id)}`,
        };
    }
    const id = encodeURIComponent(item.id);
    if (item.kind === 'parameter') return { label: `Parameter ${item.id}`, to: `/admin/parameters/${id}/edit` };
    if (item.kind === 'question') return { label: `Question ${item.id}`, to: `/admin/questions/${id}/edit` };
    return { label: `Language ${item.id}`, to: `/languages/${id}/edit` };
}

function LastWorkedOnCard({ items }) {
    return (
        <div className="card counter-card">
            <h3 className="admin-label">Last worked on</h3>
            <div className="counter-list">
                {items.length === 0 ? (
                    <p className="muted small" style={{ margin: '0.25rem 0 0' }}>Nothing yet.</p>
                ) : items.map(item => {
                    const { label, to } = workedOnLink(item);
                    return (
                        <Link key={`${item.kind}-${label}`} to={to} className="worked-row hover-row">
                            <span className="row-main">{label}</span>
                            <span className="muted">{formatBackendDate(item.at, WORKED_ON_DATE)}</span>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}

function teamActivityText(person) {
    const parts = [];
    if (person.answers) {
        const languages = person.languages.join(', ') + (person.more_languages ? ` +${person.more_languages}` : '');
        parts.push(`${person.answers} answer${person.answers === 1 ? '' : 's'} in ${languages}`);
    }
    if (person.other_edits) parts.push(`${person.other_edits} other edit${person.other_edits === 1 ? '' : 's'}`);
    return parts.join(' · ');
}

function TeamActivityCard({ people }) {
    return (
        <div className="card counter-card">
            <h3 className="admin-label">Team activity · last 7 days</h3>
            <div className="counter-list">
                {people.length === 0 ? (
                    <p className="muted small" style={{ margin: '0.25rem 0 0' }}>No activity.</p>
                ) : people.map(person => (
                    <div key={person.user} className="team-row hover-row">
                        <strong>{person.user}</strong>
                        <span className="team-row__what">{teamActivityText(person)}</span>
                        <span className="muted" title={formatBackendDate(person.last_at)}>{fmtAgo(person.last_at)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function ProgressCard({ title, rows }) {
    return (
        <div className="card counter-card">
            <h3 className="admin-label">{title}</h3>
            <div className="counter-list" style={{ marginTop: '0.25rem' }}>
                {rows.map(row => (
                    <Link
                        key={row.id}
                        to={row.to}
                        className="progress-row hover-row"
                        title={`${row.name} · ${row.pct}% · ${completionMeta(row.completion).label}${row.forced ? ' (forced by a super-admin)' : ''}`}
                    >
                        <span className="progress-row__name row-main">{row.shown}</span>
                        <span className="assignment-row__bar">
                            <span style={{ width: `${row.pct}%`, background: completionMeta(row.completion).color }} />
                        </span>
                        <span className="progress-row__label">{row.label}</span>
                        <span className="progress-row__who" title={row.who.join(', ')}>{row.who.join(', ') || '—'}</span>
                        <span className="progress-row__when" title={formatBackendDate(row.when)}>{fmtAgo(row.when)}</span>
                    </Link>
                ))}
            </div>
        </div>
    );
}

const MAX_CHIPS = 5;
const LINK_STYLE = { fontWeight: 600 };

const languageChips = (groups, countOf) => groups.map(g => ({
    key: g.language_id,
    label: g.language_id,
    count: countOf(g),
    title: `${g.language_name}: ${g.params.map(p => p.id).join(', ')}`,
    to: `/languages/${g.language_id}/data?param=${encodeURIComponent(g.params[0].id)}`,
}));

function ToFixRow({ icon, title, chips, open, onToggle }) {
    if (!chips.length) return null;
    const shown = open ? chips : chips.slice(0, MAX_CHIPS);
    const hiddenCount = chips.length - shown.length;
    return (
        <div className="to-fix-row hover-row">
            {icon}
            <span className="to-fix-title">{title}</span>
            <span className="to-fix-links">
                {shown.map(c => (
                    <Link key={c.key} to={c.to} title={c.title} style={LINK_STYLE}>
                        {c.label}{c.count > 1 ? ` (${c.count})` : ''}
                    </Link>
                ))}
                {hiddenCount > 0 && (
                    <button type="button" className="to-fix-more" onClick={() => onToggle(true)}>+{hiddenCount} more</button>
                )}
                {open && chips.length > MAX_CHIPS && (
                    <button type="button" className="to-fix-more" onClick={() => onToggle(false)}>less</button>
                )}
            </span>
        </div>
    );
}

function ToFixCard({ data }) {
    const panel = useContext(PanelContext);
    const [openRows, setOpenRows] = useState(() => new Set());
    const toggleRow = (key, open) => {
        const next = new Set(openRows);
        if (open) next.add(key);
        else next.delete(key);
        setOpenRows(next);
        if (next.size > 0) panel?.expand();
        else panel?.collapse();
    };
    const { conflicts, unusable_conditions, to_recheck, fake_examples, needs_work } = data;
    const paramCount = (g) => g.params.length;
    const fakeCount = (g) => g.params.reduce((n, p) => n + p.count, 0);

    const rows = [
        {
            key: 'conflicts', icon: <NoticeIcon kind="conflict" />, title: 'Answer conflicts',
            chips: languageChips(conflicts, paramCount),
        },
        {
            key: 'unusable', icon: <UncertainMark />, title: 'Unusable conditions',
            chips: unusable_conditions.map(c => ({
                key: c.param_id, label: c.param_id, title: c.reason,
                to: `/admin/parameters/${encodeURIComponent(c.param_id)}/edit`,
            })),
        },
        {
            key: 'recheck', icon: <NoticeIcon kind="review" />, title: 'Modified questions',
            chips: languageChips(to_recheck, paramCount),
        },
        {
            key: 'fake', icon: <NoticeIcon kind="fake" />, title: 'Fake examples',
            chips: languageChips(fake_examples, fakeCount),
        },
        {
            key: 'needs-work', icon: <NoticeIcon kind="needs-work" />, title: 'Needs work',
            chips: needs_work.map(p => ({
                key: p.id, label: p.id, title: `Needs work: ${needsWorkLabels(p.sections).join(', ')}`,
                to: `/admin/parameters/${encodeURIComponent(p.id)}/edit?focus=${firstNeedsWorkSection(p.sections)}`,
            })),
        },
    ].filter(row => row.chips.length > 0);

    return (
        <div className="card counter-card">
            <h3 className="admin-label">To fix</h3>
            <div className="counter-list">
                {rows.length === 0
                    ? <p className="muted small" style={{ margin: '0.25rem 0 0' }}>Nothing to fix.</p>
                    : rows.map(({ key, ...row }) => (
                        <ToFixRow key={key} {...row} open={openRows.has(key)} onToggle={(open) => toggleRow(key, open)} />
                    ))}
            </div>
        </div>
    );
}

function truncateWords(text, n) {
    if (!text) return '';
    const words = text.split(/\s+/);
    if (words.length <= n) return text;
    return words.slice(0, n).join(' ') + '…';
}

function LatestChangesCard({ items }) {
    const [expanded, setExpanded] = useState(() => new Set());
    const navigate = useNavigate();

    const toggle = (id) => setExpanded(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    return (
        <div className="card counter-card">
            <h3 className="admin-label">Latest Changes</h3>
            <div className="counter-list">
                {items.length === 0 ? (
                    <p className="muted small" style={{ margin: '0.25rem 0 0' }}>No recent changes found.</p>
                ) : items.map(c => {
                    const truncated = truncateWords(c.change_note, 10);
                    const isTruncated = c.change_note && truncated !== c.change_note;
                    const isExpanded = expanded.has(c.id);
                    return (
                        <div
                            key={c.id}
                            className="change-row hover-row"
                            role="link"
                            tabIndex={0}
                            onClick={() => navigate(`/admin/parameters/${c.parameter_id}/edit`)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) navigate(`/admin/parameters/${c.parameter_id}/edit`); }}
                        >
                            <span className="change-row__param row-main">{c.parameter_id}</span>
                            {!c.change_note ? (
                                <span className="muted">—</span>
                            ) : isTruncated ? (
                                <button
                                    type="button"
                                    className="latest-change-note"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggle(c.id);
                                    }}
                                    title={isExpanded ? 'Click to collapse' : 'Click to expand'}
                                >
                                    {isExpanded ? c.change_note : truncated}
                                    <span className="note-caret" aria-hidden="true">{isExpanded ? '▲' : '▼'}</span>
                                </button>
                            ) : (
                                <span>{c.change_note}</span>
                            )}
                            <span className="change-row__by">{c.user?.name || '—'}</span>
                            <span className="muted change-row__date">{fmtDateShort(c.created_at)}</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function UserDashboard() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        api.get('/api/user/dashboard')
            .then(res => setData(res.data))
            .catch(err => setError(err.response?.data?.detail || 'Error loading the dashboard.'))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="container">Loading...</div>;
    if (error) return <div className="container alert alert-error">{error}</div>;
    if (!data) return null;

    const { languages, parameters = [] } = data;

    return (
        <div className="assignment-page">
            {(languages.length > 0 || parameters.length === 0) && (
                <section className="assignment-section">
                    <h3>Your assigned languages ({languages.length})</h3>
                    {languages.length === 0 ? (
                        <p className="muted">No languages assigned. Contact an admin if you think this is an error.</p>
                    ) : (
                        languages.map(l => (
                            <AssignmentRow
                                key={l.id}
                                id={l.id}
                                name={l.name_full}
                                badge={<StatusBadge status={l.status} />}
                                to={`/languages/${l.id}/data`}
                                progressLabel={`${l.complete_params}/${l.total_params} parameters`}
                                progressPct={l.progress_pct}
                                completion={l.completion}
                                forced={l.completion_forced}
                                note={l.status === 'draft' ? l.rejection_note : null}
                            />
                        ))
                    )}
                </section>
            )}
            {parameters.length > 0 && (
                <section className="assignment-section">
                    <h3>Your assigned parameters ({parameters.length})</h3>
                    {parameters.map(p => (
                        <AssignmentRow
                            key={p.id}
                            id={p.id}
                            name={p.name}
                            to={`/parameters/${p.id}/data`}
                            progressLabel={`${p.complete_languages}/${p.total_languages} languages`}
                            progressPct={p.progress_pct}
                            completion={p.completion}
                        />
                    ))}
                </section>
            )}
        </div>
    );
}

function AssignmentRow({ id, name, badge, to, progressLabel, progressPct, completion, forced = false, note }) {
    return (
        <Link to={to} className="assignment-row">
            <div className="assignment-row__main">
                <strong>{id}</strong>
                <span>{name}</span>
                {badge}
            </div>
            <div
                className="assignment-row__progress"
                title={`${progressPct}% · ${completionMeta(completion).label}${forced ? ' (forced by a super-admin)' : ''}`}
            >
                <span>{progressLabel}</span>
                <div className="assignment-row__bar">
                    <div style={{ width: `${progressPct}%`, background: completionMeta(completion).color }} />
                </div>
            </div>
            {note && (
                <div className="lang-rejection-note assignment-row__note">
                    <strong>Admin feedback:</strong> {note}
                </div>
            )}
        </Link>
    );
}
