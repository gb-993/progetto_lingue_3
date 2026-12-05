import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { NoticeIcon, UncertainMark } from '../../components/Notice';
import { MenuButton, DropdownItem } from '../../components/ActionsMenu';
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
            <header className="dashboard-hero" style={{ marginBottom: '1.25rem' }}>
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
const GROWING_WIDGETS = ['awaiting-review', 'languages-progress', 'parameters-progress', LATEST_CHANGES];
const WIDGET_KEYS = WIDGETS.map(w => w.key);
const DEFAULT_LAYOUT = { selected: ['to-fix', LATEST_CHANGES], order: WIDGET_KEYS };
const NARROW_SCREEN = '(max-width: 900px)';
const WIDGETS_STORAGE_KEY = 'pcm-dashboard-widgets';

function readSavedLayout() {
    try {
        const saved = JSON.parse(localStorage.getItem(WIDGETS_STORAGE_KEY));
        const selected = Array.isArray(saved) ? saved : saved?.selected;
        if (!Array.isArray(selected)) return DEFAULT_LAYOUT;
        const savedOrder = (Array.isArray(saved?.order) ? saved.order : []).filter(key => WIDGET_KEYS.includes(key));
        return {
            selected: selected.filter(key => WIDGET_KEYS.includes(key)),
            order: [...savedOrder, ...WIDGET_KEYS.filter(key => !savedOrder.includes(key))],
        };
    } catch {
        return DEFAULT_LAYOUT;
    }
}

function useNarrowScreen() {
    const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_SCREEN).matches);
    useEffect(() => {
        const query = window.matchMedia(NARROW_SCREEN);
        const update = () => setNarrow(query.matches);
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);
    return narrow;
}

function moveOnto(list, moved, target) {
    const from = list.indexOf(moved);
    const to = list.indexOf(target);
    if (from === to) return list;
    const next = list.filter(key => key !== moved);
    next.splice(to, 0, moved);
    return next;
}

const labelOf = (key) => WIDGETS.find(w => w.key === key).label;

function EditablePanel({ panelKey, editing, dragging, onDragStart, onDragOver, onRemove, children }) {
    const classes = ['dashboard-panel'];
    if (GROWING_WIDGETS.includes(panelKey)) classes.push('is-growing');
    if (editing) classes.push('is-editing');
    if (dragging === panelKey) classes.push('is-dragging');
    return (
        <div
            className={classes.join(' ')}
            draggable={editing}
            onDragStart={editing ? (e) => {
                e.dataTransfer.setData('text/plain', panelKey);
                onDragStart(panelKey);
            } : undefined}
            onDragOver={editing ? (e) => {
                e.preventDefault();
                onDragOver(panelKey);
            } : undefined}
        >
            {editing && (
                <div className="dashboard-panel__tools">
                    <span className="dashboard-panel__handle" title="Drag to move" aria-hidden="true">⋮⋮</span>
                    <button type="button" className="dashboard-panel__remove" onClick={() => onRemove(panelKey)} title={`Remove ${labelOf(panelKey)}`} aria-label={`Remove ${labelOf(panelKey)}`}>×</button>
                </div>
            )}
            {children}
        </div>
    );
}

function fitToPageBottom(grid) {
    if (grid.classList.contains('is-single')) {
        grid.style.minHeight = '';
        return;
    }
    const sidebar = document.querySelector('.sidebar');
    const bottom = sidebar ? sidebar.getBoundingClientRect().bottom : window.innerHeight;
    grid.style.minHeight = `${Math.max(0, bottom - grid.getBoundingClientRect().top)}px`;
}

function AdminDashboard() {
    const [layout, setLayout] = useState(readSavedLayout);
    const [editing, setEditing] = useState(false);
    const [dragging, setDragging] = useState(null);
    const narrow = useNarrowScreen();
    const gridRef = useRef(null);

    useEffect(() => {
        if (!dragging) return undefined;
        const stop = () => setDragging(null);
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

    useLayoutEffect(() => {
        const grid = gridRef.current;
        if (!grid) return undefined;
        const fit = () => fitToPageBottom(grid);
        fit();
        window.addEventListener('resize', fit);
        return () => window.removeEventListener('resize', fit);
    }, [data, layout, narrow]);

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
    const visible = (key) => layout.selected.includes(key);
    const hidden = WIDGET_KEYS.filter(key => !visible(key));
    const panelProps = {
        editing,
        dragging,
        onDragStart: setDragging,
        onDragOver: (target) => {
            if (dragging && dragging !== target) changeLayout({ ...layout, order: moveOnto(layout.order, dragging, target) });
        },
        onRemove: (key) => changeLayout({ ...layout, selected: layout.selected.filter(k => k !== key) }),
    };
    const panels = layout.order.filter(visible).map(key => (
        <EditablePanel key={key} panelKey={key} {...panelProps}>{cards[key]}</EditablePanel>
    ));
    const columns = narrow || panels.length < 2
        ? [panels]
        : [panels.filter((_, i) => i % 2 === 0), panels.filter((_, i) => i % 2 === 1)];

    return (
        <>
            <div className="dashboard-toolbar">
                {editing ? (
                    <>
                        {hidden.length > 0 && (
                            <MenuButton label="+ Add panel">
                                {hidden.map(key => (
                                    <DropdownItem key={key} onClick={() => changeLayout({ ...layout, selected: [...layout.selected, key] })}>
                                        {labelOf(key)}
                                    </DropdownItem>
                                ))}
                            </MenuButton>
                        )}
                        <button type="button" className="btn btn--primary btn--small" onClick={() => setEditing(false)}>Done</button>
                    </>
                ) : (
                    <button type="button" className="btn btn--small" onClick={() => setEditing(true)}>Edit dashboard</button>
                )}
            </div>
            <div ref={gridRef} className={`dashboard-grid-admin${columns.length === 1 ? ' is-single' : ''}`}>
                {columns.map((column, i) => column.length > 0 && <div key={i} className="admin-counters">{column}</div>)}
            </div>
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
                        <div key={l.id} style={{ marginBottom: '0.2rem', fontSize: '0.85rem' }}>
                            <Link
                                to={`/languages/${l.id}/data`}
                                style={{ fontWeight: 600 }}
                            >
                                → Review {l.name_full}
                            </Link>
                        </div>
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
                        <div style={{ maxHeight: '160px', overflowY: 'auto', padding: '0.2rem 0.5rem' }}>
                            {expandedList.map(l => (
                                <div key={l.id} style={{
                                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                    fontSize: '0.78rem', padding: '0.15rem 0',
                                    borderBottom: '1px solid var(--border)',
                                }}>
                                    <Link to={`/languages/${l.id}/data`} title={l.name_full}>
                                        {l.name_full}
                                    </Link>
                                    <span className="muted" style={{ fontSize: '0.7rem' }}>{l.id}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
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
            {items.length === 0 ? (
                <p className="muted small" style={{ margin: '0.25rem 0 0' }}>Nothing yet.</p>
            ) : items.map(item => {
                const { label, to } = workedOnLink(item);
                return (
                    <Link key={`${item.kind}-${label}`} to={to} className="worked-row">
                        <span>{label}</span>
                        <span className="muted">{formatBackendDate(item.at, WORKED_ON_DATE)}</span>
                    </Link>
                );
            })}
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
            {people.length === 0 ? (
                <p className="muted small" style={{ margin: '0.25rem 0 0' }}>No activity.</p>
            ) : people.map(person => (
                <div key={person.user} className="team-row">
                    <strong>{person.user}</strong>
                    <span className="team-row__what">{teamActivityText(person)}</span>
                    <span className="muted" title={formatBackendDate(person.last_at)}>{fmtAgo(person.last_at)}</span>
                </div>
            ))}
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
                        className="progress-row"
                        title={`${row.name} · ${row.pct}% · ${completionMeta(row.completion).label}${row.forced ? ' (forced by a super-admin)' : ''}`}
                    >
                        <span className="progress-row__name">{row.shown}</span>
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

function ToFixRow({ icon, title, total, chips }) {
    const [expanded, setExpanded] = useState(false);
    if (!chips.length) return null;
    const shown = expanded ? chips : chips.slice(0, MAX_CHIPS);
    const hiddenCount = chips.length - shown.length;
    return (
        <div className="to-fix-row">
            {icon}
            <span className="to-fix-title">{title}</span>
            <span className="to-fix-total">{total}</span>
            <span className="to-fix-links">
                {shown.map(c => (
                    <Link key={c.key} to={c.to} title={c.title} style={LINK_STYLE}>
                        {c.label}{c.count > 1 ? ` (${c.count})` : ''}
                    </Link>
                ))}
                {hiddenCount > 0 && (
                    <button type="button" className="to-fix-more" onClick={() => setExpanded(true)}>
                        +{hiddenCount} more
                    </button>
                )}
                {expanded && chips.length > MAX_CHIPS && (
                    <button type="button" className="to-fix-more" onClick={() => setExpanded(false)}>
                        less
                    </button>
                )}
            </span>
        </div>
    );
}

function ToFixCard({ data }) {
    const { conflicts, unusable_conditions, to_recheck, fake_examples, needs_work } = data;
    const paramCount = (g) => g.params.length;
    const fakeCount = (g) => g.params.reduce((n, p) => n + p.count, 0);
    const sum = (groups, countOf) => groups.reduce((n, g) => n + countOf(g), 0);

    const rows = [
        {
            key: 'conflicts', icon: <NoticeIcon kind="conflict" />, title: 'Answer conflicts',
            total: sum(conflicts, paramCount), chips: languageChips(conflicts, paramCount),
        },
        {
            key: 'unusable', icon: <UncertainMark />, title: 'Unusable conditions',
            total: unusable_conditions.length,
            chips: unusable_conditions.map(c => ({
                key: c.param_id, label: c.param_id, title: c.reason,
                to: `/admin/parameters/${encodeURIComponent(c.param_id)}/edit`,
            })),
        },
        {
            key: 'recheck', icon: <NoticeIcon kind="review" />, title: 'Modified questions',
            total: sum(to_recheck, paramCount), chips: languageChips(to_recheck, paramCount),
        },
        {
            key: 'fake', icon: <NoticeIcon kind="fake" />, title: 'Fake examples',
            total: sum(fake_examples, fakeCount), chips: languageChips(fake_examples, fakeCount),
        },
        {
            key: 'needs-work', icon: <NoticeIcon kind="needs-work" />, title: 'Needs work',
            total: needs_work.length,
            chips: needs_work.map(p => ({
                key: p.id, label: p.id, title: `Needs work: ${needsWorkLabels(p.sections).join(', ')}`,
                to: `/admin/parameters/${encodeURIComponent(p.id)}/edit?focus=${firstNeedsWorkSection(p.sections)}`,
            })),
        },
    ].filter(row => row.chips.length > 0);

    return (
        <div className="card counter-card">
            <h3 className="admin-label">To fix</h3>
            {rows.length === 0
                ? <p className="muted small" style={{ margin: '0.25rem 0 0' }}>Nothing to fix.</p>
                : rows.map(({ key, ...row }) => <ToFixRow key={key} {...row} />)}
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

    const toggle = (id) => setExpanded(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    return (
        <section className="card latest-changes-card">
            <div className="latest-changes-head">
                <h3 className="admin-label" style={{ margin: 0 }}>Latest Changes</h3>
            </div>
            <div className="latest-changes-body">
                {items.length === 0 ? (
                    <p className="muted small" style={{ padding: '1rem 1.25rem', textAlign: 'center' }}>
                        No recent changes found.
                    </p>
                ) : (
                    <table className="table" style={{ margin: 0, width: '100%' }}>
                        <thead>
                            <tr>
                                <th style={{ paddingLeft: '1.25rem' }}>Param</th>
                                <th>Note</th>
                                <th>By</th>
                                <th>Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map(c => {
                                const truncated = truncateWords(c.change_note, 10);
                                const isTruncated = c.change_note && truncated !== c.change_note;
                                const isExpanded = expanded.has(c.id);
                                return (
                                    <tr key={c.id}>
                                        <td style={{ paddingLeft: '1.25rem', fontWeight: 'bold' }}>
                                            <Link to={`/admin/parameters/${c.parameter_id}/edit`}>
                                                {c.parameter_id}
                                            </Link>
                                        </td>
                                        <td style={{ maxWidth: '250px' }}>
                                            {c.change_note ? (
                                                isTruncated ? (
                                                    <button
                                                        type="button"
                                                        className="latest-change-note"
                                                        onClick={() => toggle(c.id)}
                                                        title={isExpanded ? 'Click to collapse' : 'Click to expand'}
                                                        style={{
                                                            background: 'none', border: 'none', padding: 0,
                                                            margin: 0, font: 'inherit', color: 'inherit',
                                                            textAlign: 'left', cursor: 'pointer',
                                                        }}
                                                    >
                                                        {isExpanded ? c.change_note : truncated}
                                                        <span className="note-caret" aria-hidden="true">
                                                            {isExpanded ? '▲' : '▼'}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <span>{c.change_note}</span>
                                                )
                                            ) : (
                                                <span className="muted">—</span>
                                            )}
                                        </td>
                                        <td>{c.user?.name || '—'}</td>
                                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDateShort(c.created_at)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </section>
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
