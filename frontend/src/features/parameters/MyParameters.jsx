import { useState, useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { ActionsHeader, ActionsCell } from '../../components/ActionsMenu';

const COMPLETION_BADGE = {
    empty: { label: 'Empty', cls: '' },
    incomplete: { label: 'Incomplete', cls: 'warn' },
    complete: { label: 'Complete', cls: 'ok' },
};

export default function MyParameters() {
    const { isAdmin } = useAuth();
    if (isAdmin) return <Navigate to="/admin/parameters" replace />;
    return <AssignedParameterList />;
}

function AssignedParameterList() {
    const [parameters, setParameters] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        api.get('/api/user/dashboard')
            .then(res => setParameters(res.data.parameters || []))
            .catch(err => setError(err.response?.data?.detail || 'Could not load the parameters.'))
            .finally(() => setLoading(false));
    }, []);

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Parameters</h1>
            </header>

            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                {error && <div style={{ color: 'var(--brand)', padding: '1rem' }}>{error}</div>}
                <table className="table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Name</th>
                            <th className="hide-mobile" title="Completion of the language squares (automatic)">Completion</th>
                            <th className="hide-mobile">Progress</th>
                            <ActionsHeader />
                        </tr>
                    </thead>
                    <tbody>
                        {loading && (
                            <tr>
                                <td colSpan="5" className="muted" style={{ textAlign: 'center', padding: '2rem' }}>Loading parameters…</td>
                            </tr>
                        )}
                        {parameters.map(parameter => {
                            const badge = COMPLETION_BADGE[parameter.completion] || COMPLETION_BADGE.empty;
                            return (
                                <tr key={parameter.id}>
                                    <td style={{ fontWeight: 'bold' }}>{parameter.id}</td>
                                    <td>{parameter.name}</td>
                                    <td className="hide-mobile">
                                        <span className={`status ${badge.cls}`} style={{ fontSize: '0.75rem', padding: '0.15rem 0.55rem' }}>
                                            {badge.label}
                                        </span>
                                    </td>
                                    <td className="muted small hide-mobile">
                                        {parameter.complete_languages}/{parameter.total_languages} languages
                                    </td>
                                    <ActionsCell>
                                        <Link to={`/parameters/${parameter.id}/data`} className="btn btn--primary">Data</Link>
                                    </ActionsCell>
                                </tr>
                            );
                        })}
                        {parameters.length === 0 && !loading && (
                            <tr>
                                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem' }}>No parameters assigned.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
