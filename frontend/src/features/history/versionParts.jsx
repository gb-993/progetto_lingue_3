import { Fragment, useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { formatBackendDate } from '../../utils/dateFormat';
import {
    ENTITY_LABELS, OPERATION_LABELS, SOURCE_LABELS, VERBS,
    authorOf, targetOf, changedFieldsText, groupByDay,
} from './versionLabels';

const fmtValue = (v) => {
    if (v === null || v === undefined) return <span className="muted">—</span>;
    if (v === '') return <span className="muted">(empty)</span>;
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v)) {
        if (v.length === 0) return <span className="muted">(none)</span>;
        if (typeof v[0] === 'object' && v[0] !== null) {
            return (
                <ol style={{ margin: 0, paddingLeft: '1.2em' }}>
                    {v.map((item, i) => (
                        <li key={i} style={{ marginBottom: '0.35rem' }}>
                            {Object.entries(item).filter(([, val]) => val !== '' && val !== null && val !== undefined).map(([k, val]) => (
                                <div key={k}><strong>{k}:</strong> {String(val)}</div>
                            ))}
                        </li>
                    ))}
                </ol>
            );
        }
        return v.join(', ');
    }
    if (typeof v === 'object') return <pre style={{ margin: 0, fontSize: 'var(--fs-md)' }}>{JSON.stringify(v, null, 2)}</pre>;
    return String(v);
};

function VersionRow({ version, showTarget, showLabel, active, onToggle }) {
    const target = targetOf(version);
    const entityName = (ENTITY_LABELS[version.entity_type]?.name || version.entity_type).toLowerCase();
    const fields = changedFieldsText(version.changed_fields);
    const time = formatBackendDate(version.created_at, { hour: '2-digit', minute: '2-digit' });

    return (
        <tr
            className={`version-row${active ? ' is-open' : ''}`}
            onClick={onToggle}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); }
            }}
            tabIndex={0}
            aria-expanded={active}
        >
            <td className="muted" style={{ whiteSpace: 'nowrap' }}>{time}</td>
            <td>
                <strong>{authorOf(version)}</strong>
                {' '}{VERBS[version.operation] || version.operation}
                {showTarget ? (
                    <>
                        {fields && ` ${fields} in`}
                        {' '}{entityName} <strong>{target.id}</strong>
                        {showLabel && target.label && <span className="muted"> — {target.label}</span>}
                    </>
                ) : ` ${fields || `this ${entityName}`}`}
                {version.note && (
                    <span className="muted" style={{ display: 'block', marginTop: '0.15rem', wordBreak: 'break-word' }}>
                        {version.note}
                    </span>
                )}
            </td>
        </tr>
    );
}

const sameTargetAsPrevious = (previous, version) => !!previous
    && previous.entity_type === version.entity_type
    && previous.entity_id === version.entity_id
    && targetOf(previous).label === targetOf(version).label;

export function VersionFeed({ items, showTarget = true, activeId, onSelect, renderDetail }) {
    if (items.length === 0) return null;
    return (
        <table className="table" style={{ marginBottom: 0 }}>
            <thead>
                <tr>
                    <th style={{ width: '1%' }}>When</th>
                    <th>Change</th>
                </tr>
            </thead>
            {groupByDay(items).map(group => (
                <tbody key={group.key}>
                    <tr className="version-day">
                        <td colSpan={2}>{group.title}</td>
                    </tr>
                    {group.items.map((v, i) => (
                        <Fragment key={v.id}>
                            <VersionRow
                                version={v}
                                showTarget={showTarget}
                                showLabel={!sameTargetAsPrevious(group.items[i - 1], v)}
                                active={activeId === v.id}
                                onToggle={() => onSelect(activeId === v.id ? null : v.id)}
                            />
                            {renderDetail && activeId === v.id && (
                                <tr className="version-detail">
                                    <td colSpan={2}>{renderDetail(v.id)}</td>
                                </tr>
                            )}
                        </Fragment>
                    ))}
                </tbody>
            ))}
        </table>
    );
}

export function VersionDetail({ versionId, showEditLink = true, onNavigate }) {
    const [loaded, setLoaded] = useState({ id: null, data: null, error: '' });

    useEffect(() => {
        let cancelled = false;
        api.get(`/api/admin/versions/${versionId}`)
            .then(res => { if (!cancelled) setLoaded({ id: versionId, data: res.data, error: '' }); })
            .catch(err => { if (!cancelled) setLoaded({ id: versionId, data: null, error: err.response?.data?.detail || 'Loading error.' }); });
        return () => { cancelled = true; };
    }, [versionId]);

    if (loaded.id !== versionId) return <p>Loading...</p>;
    if (loaded.error) return <div className="alert alert-error">{loaded.error}</div>;
    return <VersionDiffView data={loaded.data} showEditLink={showEditLink} onNavigate={onNavigate} />;
}

function VersionDiffView({ data, showEditLink, onNavigate }) {
    const ent = ENTITY_LABELS[data.entity_type] || { name: data.entity_type, color: 'var(--text-muted)' };
    const op = OPERATION_LABELS[data.operation] || { label: data.operation, color: 'var(--text-muted)' };
    const src = SOURCE_LABELS[data.source] || { label: data.source };

    const [snapshotOpen, setSnapshotOpen] = useState(false);

    const changedFields = Object.keys(data.diff || {}).sort();
    const allFields = useMemo(() => {
        const keys = new Set([
            ...Object.keys(data.snapshot || {}),
            ...Object.keys(data.previous_snapshot || {}),
        ]);
        return Array.from(keys).sort();
    }, [data]);

    const editLink = useMemo(() => {
        switch (data.entity_type) {
            case 'parameter': return `/admin/parameters/${data.entity_id}/edit`;
            case 'question': return `/admin/questions/${data.entity_id}/edit`;
            case 'language': return `/languages/${data.entity_id}/edit`;
            case 'motivation': return `/admin/motivations`;
            case 'answer': {
                const langId = data.snapshot?.language_id;
                return langId ? `/languages/${langId}/data` : null;
            }
            default: return null;
        }
    }, [data]);

    return (
        <>
            <div style={{
                background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text)',
                padding: '0.85rem', borderRadius: '6px', marginBottom: '1rem',
            }}>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                    <span style={{ fontSize: 'var(--fs-sm)', color: ent.color, fontWeight: 'var(--fw-bold)' }}>{ent.name.toUpperCase()}</span>
                    <strong style={{ fontSize: 'var(--fs-1)' }}>{data.entity_id}</strong>
                    <span style={{ background: op.color, color: '#fff', padding: '0.1rem 0.5rem', borderRadius: '999px', fontSize: 'var(--fs-sm)', fontWeight: 'var(--fw-bold)' }}>
                        {op.label}
                    </span>
                </div>
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                    {formatBackendDate(data.created_at)} · {src.label}
                    {data.user && ` · ${data.user.name}`}
                </div>
                {data.note && (
                    <div className="alert alert-warning" style={{ marginTop: '0.5rem', padding: '0.4rem 0.6rem', borderLeft: '3px solid var(--warn)', fontSize: 'var(--fs-md)' }}>
                        <strong>Note:</strong> {data.note}
                    </div>
                )}
                {showEditLink && editLink && (
                    <div style={{ marginTop: '0.6rem' }}>
                        <Link to={editLink} onClick={onNavigate} style={{ textDecoration: 'underline' }}>Go to the edit page</Link>
                    </div>
                )}
            </div>

            {changedFields.length > 0 && (
                <>
                    <h3 style={{ marginBottom: '0.5rem' }}>Modified fields ({changedFields.length})</h3>
                    <div style={{ marginBottom: '1.5rem', border: '1px solid var(--border)', borderRadius: '6px', overflowX: 'auto' }}>
                        <table className="table" style={{ marginBottom: 0 }}>
                            <thead>
                                <tr>
                                    <th style={{ width: '180px' }}>Field</th>
                                    <th>Before</th>
                                    <th>Now</th>
                                </tr>
                            </thead>
                            <tbody>
                                {changedFields.map(f => (
                                    <tr key={f}>
                                        <td style={{ fontWeight: 'var(--fw-bold)' }}>{f}</td>
                                        <td style={{ background: 'var(--pill-bad-bg)', whiteSpace: 'pre-wrap', fontSize: 'var(--fs-md)' }}>
                                            {fmtValue(data.diff[f].old)}
                                        </td>
                                        <td style={{ background: 'var(--pill-ok-bg)', whiteSpace: 'pre-wrap', fontSize: 'var(--fs-md)' }}>
                                            {fmtValue(data.diff[f].new)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            <button
                type="button"
                onClick={() => setSnapshotOpen(o => !o)}
                aria-expanded={snapshotOpen}
                style={{
                    display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%',
                    background: 'transparent', border: 'none', padding: '0.25rem 0',
                    cursor: 'pointer', color: 'var(--text)', textAlign: 'left',
                    marginBottom: '0.5rem',
                }}
            >
                <span style={{
                    display: 'inline-block', transform: snapshotOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease', fontSize: '0.85rem',
                }}>▶</span>
                <h3 style={{ margin: 0 }}>Full snapshot ({allFields.length} fields)</h3>
            </button>
            {snapshotOpen && (
                <div style={{ border: '1px solid var(--border)', borderRadius: '6px', overflowX: 'auto' }}>
                    <table className="table" style={{ marginBottom: 0, fontSize: 'var(--fs-md)' }}>
                        <thead>
                            <tr>
                                <th>Field</th>
                                <th>Value</th>
                            </tr>
                        </thead>
                        <tbody>
                            {allFields.map(f => (
                                <tr key={f}>
                                    <td style={{ fontWeight: 'var(--fw-semibold)' }}>{f}</td>
                                    <td style={{ whiteSpace: 'pre-wrap' }}>{fmtValue(data.snapshot[f])}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}

export function LoadMore({ feed }) {
    if (!feed.hasMore) return null;
    return (
        <div style={{ textAlign: 'center', padding: '0.75rem' }}>
            <button type="button" className="btn" onClick={feed.loadMore} disabled={feed.loading}>
                {feed.loading ? 'Loading...' : `Show older changes (${feed.total - feed.items.length})`}
            </button>
        </div>
    );
}
