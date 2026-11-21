import { useState, useEffect } from 'react';
import api from '../../api';

const NO_DATA = { answers: 0, examples: 0, languages: 0 };

export function LinkedDataSummary({ stats, describeData, noDataText }) {
    return stats.answers > 0
        ? <span><strong>{stats.answers}</strong> answer(s), <strong>{stats.examples}</strong> example(s) in <strong>{stats.languages}</strong> language(s) {describeData}</span>
        : <span>{noDataText}</span>;
}

export default function QuestionDataDialog({ questionId, title, describeData, noDataText, note, actions }) {
    const [stats, setStats] = useState(null);
    const [statsLoading, setStatsLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await api.get(`/api/admin/questions/${questionId}/data-stats`);
                if (!cancelled) setStats(res.data || NO_DATA);
            } catch {
                if (!cancelled) setStats({ ...NO_DATA, error: true });
            } finally {
                if (!cancelled) setStatsLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [questionId]);

    return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
            <div className="card" style={{ width: '480px', maxWidth: '92vw' }}>
                <h3 style={{ marginTop: 0 }}>{title}</h3>
                <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.6rem 0.85rem', margin: '0.75rem 0', fontSize: '0.85rem' }}>
                    {statsLoading && <span>Loading linked data…</span>}
                    {!statsLoading && stats && (
                        <LinkedDataSummary stats={stats} describeData={describeData} noDataText={noDataText} />
                    )}
                </div>
                {note && <p className="small muted" style={{ marginTop: 0 }}>{note}</p>}
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    {actions({ stats, statsLoading })}
                </div>
            </div>
        </div>
    );
}
