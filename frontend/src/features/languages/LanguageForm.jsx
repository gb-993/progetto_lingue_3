import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import api from '../../api';
import usePresence from '../../utils/usePresence';
import ConfirmDialog from '../../components/ConfirmDialog';
import { isStaleEditError, staleEditDialog } from '../../components/staleEditDialog';

function idByName(items, name) {
    if (!name) return '';
    return items.find(item => item.name === name)?.id ?? '';
}

function withTaxonomyChoice(prev, top, fam, grp) {
    const sameId = (a, b) => String(a ?? '') === String(b ?? '');
    return {
        ...prev,
        top_family_id: top,
        family_id: fam,
        group_id: grp,
        top_level_family: sameId(top, prev.top_family_id) ? prev.top_level_family : '',
        family: sameId(fam, prev.family_id) ? prev.family : '',
        grp: sameId(grp, prev.group_id) ? prev.grp : '',
    };
}

export default function LanguageForm() {
    const { id } = useParams();
    const navigate = useNavigate();
    const isEditMode = Boolean(id);

    const othersEditing = usePresence('language', id, isEditMode && !!id);
    const [fingerprint, setFingerprint] = useState(null);
    const [staleDialog, setStaleDialog] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    const [formData, setFormData] = useState({
        id: '', name_full: '', position: 0,
        // nomi testuali, per filtri ed export
        family: '', top_level_family: '', grp: '',
        // FK alla tassonomia
        top_family_id: '', family_id: '', group_id: '',
        latitude: '', longitude: '',
        historical_language: false, assigned_user_id: '',
        isocode: '', glottocode: '', informant: '', supervisor: '',
        source: '', location: ''
    });

    const [users, setUsers] = useState([]);
    const [taxonomy, setTaxonomy] = useState({ top_families: [], orphan_families: [], orphan_groups: [] });
    const [error, setError] = useState('');
    // per avvisare se l'id cambia
    const [originalId, setOriginalId] = useState('');

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [usersRes, taxRes] = await Promise.all([
                    api.get('/api/admin/accounts'),
                    api.get('/api/admin/taxonomy/tree'),
                ]);
                setUsers(usersRes.data.filter(user => user.role === 'user'));
                setTaxonomy(taxRes.data);

                if (isEditMode) {
                    const langRes = await api.get(`/api/admin/languages/${id}`);
                    const tree = taxRes.data;
                    const treeFamilies = [...tree.top_families.flatMap(topFamily => topFamily.families), ...tree.orphan_families];
                    const treeGroups = [...treeFamilies.flatMap(family => family.groups), ...(tree.orphan_groups || [])];
                    setFormData({
                        ...langRes.data,
                        latitude: langRes.data.latitude ?? '',
                        longitude: langRes.data.longitude ?? '',
                        assigned_user_id: langRes.data.assigned_user_id ?? '',
                        top_family_id: langRes.data.top_family_id ?? idByName(tree.top_families, langRes.data.top_level_family),
                        family_id: langRes.data.family_id ?? idByName(treeFamilies, langRes.data.family),
                        group_id: langRes.data.group_id ?? idByName(treeGroups, langRes.data.grp),
                    });
                    setOriginalId(langRes.data.id || '');
                    setFingerprint(langRes.data.fingerprint);
                }
            } catch {
                setError('Could not load the data.');
            }
        };
        fetchData();
    }, [id, isEditMode, reloadKey]);

    const allFamilies = useMemo(() => [
        ...taxonomy.top_families.flatMap(topFamily => topFamily.families.map(family => ({ ...family, _topName: topFamily.name }))),
        ...taxonomy.orphan_families.map(family => ({ ...family, _topName: null })),
    ], [taxonomy]);

    const allGroups = useMemo(() => [
        ...taxonomy.top_families.flatMap(topFamily =>
            topFamily.families.flatMap(family => family.groups.map(group => ({ ...group, _famName: family.name, _topName: topFamily.name, _famTopId: topFamily.id })))
        ),
        ...taxonomy.orphan_families.flatMap(family =>
            family.groups.map(group => ({ ...group, _famName: family.name, _topName: null, _famTopId: null }))
        ),
        ...(taxonomy.orphan_groups || []).map(group => ({ ...group, _famName: null, _topName: null, _famTopId: null })),
    ], [taxonomy]);

    const familiesForSelect = useMemo(() => {
        if (!formData.top_family_id) return allFamilies;
        const topFamilyId = Number(formData.top_family_id);
        return allFamilies.filter(family => family.top_family_id === topFamilyId);
    }, [formData.top_family_id, allFamilies]);

    const groupsForSelect = useMemo(() => {
        if (!formData.family_id) {
            if (formData.top_family_id) {
                const topFamilyId = Number(formData.top_family_id);
                return allGroups.filter(group => group._famTopId === topFamilyId);
            }
            return allGroups;
        }
        const familyId = Number(formData.family_id);
        return allGroups.filter(group => group.family_id === familyId);
    }, [formData.family_id, formData.top_family_id, allGroups]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };

    // azzera family e group se non c'entrano più
    const handleTopChange = (e) => {
        const newTop = e.target.value;
        const newTopNum = newTop === '' ? null : Number(newTop);
        const currentFam = formData.family_id === '' ? null : Number(formData.family_id);
        const famObj = currentFam !== null ? allFamilies.find(family => family.id === currentFam) : null;
        let nextFam = formData.family_id;
        let nextGrp = formData.group_id;
        if (famObj && famObj.top_family_id !== newTopNum && newTopNum !== null) {
            nextFam = '';
            nextGrp = '';
        }
        setFormData(prev => withTaxonomyChoice(prev, newTop, nextFam, nextGrp));
    };

    // la top segue la family
    const handleFamilyChange = (e) => {
        const newFam = e.target.value;
        const newFamNum = newFam === '' ? null : Number(newFam);
        const famObj = newFamNum !== null ? allFamilies.find(family => family.id === newFamNum) : null;
        const newTop = famObj ? (famObj.top_family_id ?? '') : formData.top_family_id;
        let nextGrp = formData.group_id;
        const currentGrp = formData.group_id === '' ? null : Number(formData.group_id);
        if (currentGrp !== null) {
            const grpObj = allGroups.find(group => group.id === currentGrp);
            if (grpObj && grpObj.family_id !== newFamNum) nextGrp = '';
        }
        setFormData(prev => withTaxonomyChoice(prev, newTop === null ? '' : newTop, newFam, nextGrp));
    };

    // family e top seguono il group
    const handleGroupChange = (e) => {
        const newGrp = e.target.value;
        const newGrpNum = newGrp === '' ? null : Number(newGrp);
        const grpObj = newGrpNum !== null ? allGroups.find(group => group.id === newGrpNum) : null;
        let nextFam = formData.family_id;
        let nextTop = formData.top_family_id;
        if (grpObj) {
            if (grpObj.family_id !== null && grpObj.family_id !== undefined) {
                nextFam = grpObj.family_id;
                const famObj = allFamilies.find(family => family.id === grpObj.family_id);
                if (famObj && famObj.top_family_id !== null) nextTop = famObj.top_family_id;
            }
        }
        setFormData(prev => withTaxonomyChoice(
            prev,
            nextTop === null ? '' : nextTop,
            nextFam === null ? '' : nextFam,
            newGrp,
        ));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...formData,
                position: parseInt(formData.position, 10),
                latitude: formData.latitude === '' ? null : parseFloat(formData.latitude),
                longitude: formData.longitude === '' ? null : parseFloat(formData.longitude),
                assigned_user_id: formData.assigned_user_id === '' ? null : parseInt(formData.assigned_user_id, 10),
                top_family_id: formData.top_family_id === '' ? null : Number(formData.top_family_id),
                family_id: formData.family_id === '' ? null : Number(formData.family_id),
                group_id: formData.group_id === '' ? null : Number(formData.group_id),
            };

            if (isEditMode) {
                await api.put(`/api/admin/languages/${id}`, { ...payload, expected_fingerprint: fingerprint });
            } else {
                await api.post('/api/admin/languages', payload);
            }
            navigate('/languages');
        } catch (err) {
            if (isStaleEditError(err)) {
                setStaleDialog(staleEditDialog('language', reloadForm));
                return;
            }
            setError(err.response?.data?.detail || 'Error while saving.');
        }
    };

    const reloadForm = () => {
        setError('');
        setReloadKey(key => key + 1);
    };

    const unknownTaxonomyWarnings = (() => {
        const messages = [];
        if (formData.top_level_family && !formData.top_family_id) {
            const found = taxonomy.top_families.find(topFamily => topFamily.name === formData.top_level_family);
            if (!found) messages.push(`Top-Family "${formData.top_level_family}" is not in the taxonomy yet`);
        }
        if (formData.family && !formData.family_id) {
            const found = allFamilies.find(family => family.name === formData.family);
            if (!found) messages.push(`Subfamily "${formData.family}" is not in the taxonomy yet`);
        }
        if (formData.grp && !formData.group_id) {
            const found = allGroups.find(group => group.name === formData.grp);
            if (!found) messages.push(`Group "${formData.grp}" is not in the taxonomy yet`);
        }
        return messages;
    })();

    return (
        <div className="container" style={{maxWidth: '800px', marginTop: '2rem'}}>
            <div className="card">
                <header style={{
                    marginBottom: '1.5rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: '1rem', flexWrap: 'wrap',
                    ...(othersEditing > 0 ? {
                        position: 'sticky',
                        top: 'var(--topbar-height)',
                        zIndex: 5,
                        marginBottom: 0,
                        paddingTop: '0.5rem',
                        paddingBottom: '0.75rem',
                        borderBottom: '1px solid var(--border)',
                        background: 'var(--surface)',
                    } : {}),
                }}>
                    <h2 style={{ margin: 0 }}>{isEditMode ? `Edit Language: ${id}` : 'Add New Language'}</h2>
                    {othersEditing > 0 && (
                        <span
                            title="Another user is editing this language's details right now. The last save wins, so coordinate to avoid overwriting each other."
                            className="status warn" style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}
                        >
                            <span className="presence-dot" aria-hidden="true" />
                            {othersEditing > 1 ? `${othersEditing} others editing` : 'Another user editing'}
                        </span>
                    )}
                </header>

                {error && <div className="alert alert-error" style={{marginBottom: '1rem'}}>{error}</div>}

                <form onSubmit={handleSubmit} style={{display: 'flex', flexDirection: 'column', gap: '1rem'}}>
                    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem'}}>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Language ID (e.g. eng)</label>
                            <input type="text" name="id" value={formData.id} onChange={handleChange} required maxLength={10} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Position (order)</label>
                            <input type="number" name="position" value={formData.position} onChange={handleChange} required style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                    </div>

                    {isEditMode && formData.id !== originalId && (
                        <div className="alert alert-warning" style={{ marginTop: '-0.25rem', padding: '0.5rem 0.75rem', fontSize: '0.82rem' }}>
                            All answers, parameter values, parameter statuses and backups linked to this language will be re-pointed automatically.{' '}
                        </div>
                    )}

                    <div>
                        <label style={{display: 'block', fontWeight: 'bold'}}>Full name</label>
                        <input type="text" name="name_full" value={formData.name_full} onChange={handleChange} required style={{width: '100%', padding: '0.5rem'}} />
                    </div>

                    <div style={{
                        border: '1px solid var(--border)', borderRadius: '6px',
                        padding: '0.75rem',
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.5rem' }}>
                            <strong style={{ fontSize: '0.9rem' }}>Taxonomy</strong>
                            <Link to="/admin/taxonomy" className="small" style={{ fontSize: '0.78rem' }}>Manage taxonomy →</Link>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem' }}>
                            <div>
                                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>Top-Family</label>
                                <select
                                    value={formData.top_family_id}
                                    onChange={handleTopChange}
                                    style={{ width: '100%', padding: '0.45rem' }}
                                >
                                    <option value="">— None —</option>
                                    {taxonomy.top_families.map(topFamily => (
                                        <option key={topFamily.id} value={topFamily.id}>{topFamily.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>Subfamily</label>
                                <select
                                    value={formData.family_id}
                                    onChange={handleFamilyChange}
                                    style={{ width: '100%', padding: '0.45rem' }}
                                >
                                    <option value="">— None —</option>
                                    {familiesForSelect.map(family => (
                                        <option key={family.id} value={family.id}>
                                            {family._topName ? `${family.name}` : `${family.name} (no top)`}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>Group</label>
                                <select
                                    value={formData.group_id}
                                    onChange={handleGroupChange}
                                    style={{ width: '100%', padding: '0.45rem' }}
                                >
                                    <option value="">— None —</option>
                                    {groupsForSelect.map(group => (
                                        <option key={group.id} value={group.id}>
                                            {group._famName ? `${group.name}` : `${group.name} (no subfamily)`}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {unknownTaxonomyWarnings.length > 0 && (
                            <div className="alert alert-warning" style={{ marginTop: '0.6rem', padding: '0.4rem 0.6rem', fontSize: '0.78rem' }}>
                                <strong>Heads up:</strong>{' '}
                                {unknownTaxonomyWarnings.join('; ')}.
                                Create them in <Link to="/admin/taxonomy">Taxonomy</Link> with exactly the same name, or pick replacements above.
                            </div>
                        )}
                    </div>

                    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem'}}>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>ISO code</label>
                            <input type="text" name="isocode" value={formData.isocode} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Glottocode</label>
                            <input type="text" name="glottocode" value={formData.glottocode} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                    </div>

                    <div>
                        <label style={{display: 'block', fontWeight: 'bold'}}>Location</label>
                        <input type="text" name="location" value={formData.location} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                    </div>

                    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem'}}>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Latitude</label>
                            <input type="number" step="any" name="latitude" value={formData.latitude} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Longitude</label>
                            <input type="number" step="any" name="longitude" value={formData.longitude} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                    </div>

                    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem'}}>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Supervisor</label>
                            <input type="text" name="supervisor" value={formData.supervisor} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                        <div>
                            <label style={{display: 'block', fontWeight: 'bold'}}>Informant</label>
                            <input type="text" name="informant" value={formData.informant} onChange={handleChange} style={{width: '100%', padding: '0.5rem'}} />
                        </div>
                    </div>

                    <div>
                        <label style={{display: 'block', fontWeight: 'bold'}}>Source</label>
                        <textarea name="source" value={formData.source} onChange={handleChange} rows="2" style={{width: '100%', padding: '0.5rem'}} />
                    </div>

                    <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem'}}>
                        <input type="checkbox" id="historical_language" name="historical_language" checked={formData.historical_language} onChange={handleChange} />
                        <label htmlFor="historical_language" style={{fontWeight: 'bold'}}>Historical language</label>
                    </div>

                    <div style={{marginTop: '0.5rem'}}>
                        <label style={{display: 'block', fontWeight: 'bold'}}>Assign to a user</label>
                        <select name="assigned_user_id" value={formData.assigned_user_id} onChange={handleChange} style={{width: '100%', padding: '0.5rem', marginTop: '0.25rem'}}>
                            <option value="">-- No user assigned --</option>
                            {users.map(user => (
                                <option key={user.id} value={user.id}>
                                    {user.name} {user.surname} ({user.email})
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{display: 'flex', gap: '1rem', marginTop: '1.5rem'}}>
                        <button type="submit" className="btn btn--primary">Save Language</button>
                        <Link to="/languages" className="btn">Cancel</Link>
                    </div>
                </form>
            </div>

            {staleDialog && <ConfirmDialog config={staleDialog} onClose={() => setStaleDialog(null)} />}
        </div>
    );
}
