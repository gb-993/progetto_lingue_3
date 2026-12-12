import { useState, useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { ActionsHeader, ActionsCell } from '../../components/ActionsMenu';
import { COMPLETION_META } from '../../utils/completion';
import { FavoriteStar } from '../../components/FavoriteNav';
import { PARAMETER_FAVORITES, useFavoriteToggle } from '../../utils/favorites';

export default function MyParameters() {
    const { isAdmin } = useAuth();
    if (isAdmin) return <Navigate to="/admin/parameters" replace />;
    return <AssignedParameterList />;
}

function AssignedParameterList() {
    const [parameters, setParameters] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const favorites = useFavoriteToggle(PARAMETER_FAVORITES, setError);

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
                            <th className="col-fit">
                                <FavoriteStar all isFavorite={favorites.allFavorite(parameters)} onToggle={() => favorites.toggleAll(parameters)} />
                            </th>
                            <ActionsHeader />
                        </tr>
                    </thead>
                    <tbody>
                        {loading && (
                            <tr>
                                <td colSpan="6" className="muted" style={{ textAlign: 'center', padding: '2rem' }}>Loading parameters…</td>
                            </tr>
                        )}
                        {parameters.map(parameter => {
                            const badge = COMPLETION_META[parameter.completion] || COMPLETION_META.empty;
                            return (
                                <tr key={parameter.id}>
                                    <td style={{ fontWeight: 'var(--fw-bold)' }}>{parameter.id}</td>
                                    <td>{parameter.name}</td>
                                    <td className="hide-mobile">
                                        <span className={`status ${badge.cls}`} style={{ padding: '0.15rem 0.55rem' }}>
                                            {badge.label}
                                        </span>
                                    </td>
                                    <td className="muted hide-mobile">
                                        {parameter.complete_languages}/{parameter.total_languages} languages
                                    </td>
                                    <td className="col-fit">
                                        <FavoriteStar isFavorite={favorites.favoriteIds.has(parameter.id)} onToggle={() => favorites.toggle(parameter)} />
                                    </td>
                                    <ActionsCell>
                                        <Link to={`/parameters/${parameter.id}/data`} className="btn btn--primary">Data</Link>
                                    </ActionsCell>
                                </tr>
                            );
                        })}
                        {parameters.length === 0 && !loading && (
                            <tr>
                                <td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>No parameters assigned.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
