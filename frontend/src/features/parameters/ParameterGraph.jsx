import { useState, useEffect, useRef, useMemo, useCallback, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape from 'cytoscape';
import { Search, RotateCcw, Workflow, Maximize2 } from 'lucide-react';
import api from '../../api';
import usePersistentState from '../../utils/usePersistentState';

const VALUE_COLORS = {
    '+': { bg: '#16a34a', border: '#16a34a', text: '#ffffff' },
    '-': { bg: '#e9573b', border: '#e9573b', text: '#ffffff' },
    '0': { bg: '#616161', border: '#616161', text: '#ffffff' },
    '?': { bg: '#fbbf24', border: '#fbbf24', text: '#15181c' },
    'unset': { bg: '#FAFAFA', border: '#BDBDBD', text: '#000000' },
};

const CHAIN_COLOR = '#3b82f6';

const themeTextColor = () => getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#15181c';

const INITIAL_FILTERS = { schema: '', param_type: '', level: '' };

const edgeSignLabel = (edge) => `${edge.negated ? 'NOT ' : ''}${edge.sign}`;

const CY_STYLE = [
    {
        selector: 'node',
        style: {
            'background-color': VALUE_COLORS.unset.bg,
            'border-color': VALUE_COLORS.unset.border,
            'color': VALUE_COLORS.unset.text,
            'label': 'data(label)',
            'font-size': 14,
            'font-weight': 'bold',
            'text-valign': 'center',
            'text-halign': 'center',
            'width': 'label',
            'height': 'label',
            'padding': '8px',
            'shape': 'round-rectangle',
            'border-width': 1,
        },
    },
    { selector: 'node.val-plus',  style: { 'background-color': VALUE_COLORS['+'].bg, 'border-color': VALUE_COLORS['+'].border, 'color': VALUE_COLORS['+'].text } },
    { selector: 'node.val-minus', style: { 'background-color': VALUE_COLORS['-'].bg, 'border-color': VALUE_COLORS['-'].border, 'color': VALUE_COLORS['-'].text } },
    { selector: 'node.val-zero',  style: { 'background-color': VALUE_COLORS['0'].bg, 'border-color': VALUE_COLORS['0'].border, 'color': VALUE_COLORS['0'].text } },
    { selector: 'node.val-question', style: { 'background-color': VALUE_COLORS['?'].bg, 'border-color': VALUE_COLORS['?'].border, 'color': VALUE_COLORS['?'].text } },
    { selector: 'node.val-unset', style: { 'background-color': VALUE_COLORS.unset.bg, 'border-color': VALUE_COLORS.unset.border, 'color': VALUE_COLORS.unset.text } },

    { selector: 'node.focus', style: { 'border-color': themeTextColor, 'border-width': 5 } },
    { selector: 'node.up, node.down', style: { 'border-color': CHAIN_COLOR, 'border-width': 4 } },

    { selector: 'node.is-inactive', style: { 'border-style': 'dashed', 'opacity': 0.6 } },

    { selector: 'node.dimmed', style: { 'opacity': 0.18 } },
    { selector: 'node.hidden', style: { 'display': 'none' } },

    {
        selector: 'edge',
        style: {
            'curve-style': 'bezier',
            'target-arrow-shape': 'triangle',
            'width': 1.2,
            'line-color': '#90A4AE',
            'target-arrow-color': '#90A4AE',
            // il segno si vede solo sulla catena selezionata
            'font-size': 11,
            'font-weight': 'bold',
            'color': '#000000',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.95,
            'text-background-padding': 3,
            'text-rotation': 'none',
        },
    },

    {
        selector: 'edge.chain-incoming, edge.chain-outgoing',
        style: {
            'line-color': CHAIN_COLOR,
            'target-arrow-color': CHAIN_COLOR,
            'width': 3,
            'label': 'data(displaySign)',
        },
    },
    { selector: 'edge.unsatisfied', style: { 'line-style': 'dashed', 'opacity': 0.55 } },

    { selector: 'edge.dimmed', style: { 'opacity': 0.12 } },
    { selector: 'edge.hidden', style: { 'display': 'none' } },
];

const ACTIVE_LAYOUT = {
    name: 'breadthfirst',
    directed: true,
    spacingFactor: 1.2,
    padding: 20,
    fit: true,
};

export default function ParameterGraph() {
    const navigate = useNavigate();

    const [graph, setGraph] = useState(null);
    const [includeInactive, setIncludeInactive] = usePersistentState('graph:includeInactive', false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [langOptions, setLangOptions] = useState([]);
    const [selectedLang, setSelectedLang] = usePersistentState('graph:selectedLang', '');
    const [langValues, setLangValues] = useState(null);

    const [options, setOptions] = useState({ schemas: [], types: [], levels: [] });
    const [filters, setFilters] = usePersistentState('graph:filters', INITIAL_FILTERS);
    const [search, setSearch] = usePersistentState('graph:search', '');

    const [selectedId, setSelectedId] = useState(null);

    const containerRef = useRef(null);
    const legendRef = useRef(null);
    const cyRef = useRef(null);
    const finalValuesRef = useRef({});

    const fetchGraph = useCallback(async () => {
        setLoading(true); setError('');
        try {
            const res = await api.get('/api/admin/parameters/graph', {
                params: { include_inactive: includeInactive },
            });
            setGraph(res.data);
        } catch (e) {
            setError(e.response?.data?.detail || 'Error loading graph');
        } finally {
            setLoading(false);
        }
    }, [includeInactive]);

    useEffect(() => { fetchGraph(); }, [fetchGraph]);

    useEffect(() => {
        api.get('/api/tablea/options').then(res => {
            setOptions({
                schemas: res.data.opt_schemas || [],
                types:   res.data.opt_types || [],
                levels:  res.data.opt_levels || [],
            });
            setLangOptions((res.data.opt_all_languages || []).slice());
        }).catch(() => {});
    }, []);

    useEffect(() => {
        if (!selectedLang) {
            setLangValues(null);
            finalValuesRef.current = {};
            return;
        }
        api.get('/api/admin/parameters/graph/lang-values', {
            params: { lang: selectedLang, include_inactive: includeInactive },
        })
            .then(res => {
                setLangValues(res.data);
                const finalById = {};
                (res.data.nodes || []).forEach(node => { finalById[node.id] = node.final; });
                finalValuesRef.current = finalById;
            })
            .catch(() => { setLangValues(null); finalValuesRef.current = {}; });
    }, [selectedLang, includeInactive]);

    useEffect(() => {
        if (!graph || !containerRef.current) return;

        const elements = [
            ...graph.nodes.map(node => ({
                data: { id: node.id, label: node.label, name: node.name, schema: node.schema, ptype: node.param_type, level: node.level_of_comparison },
                classes: node.is_active ? '' : 'is-inactive',
            })),
            ...graph.edges.map(edge => ({
                data: {
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    sign: edge.sign,
                    negated: !!edge.negated,
                    displaySign: edgeSignLabel(edge),
                },
            })),
        ];

        if (cyRef.current) { cyRef.current.destroy(); cyRef.current = null; }

        const cy = cytoscape({
            container: containerRef.current,
            elements,
            style: CY_STYLE,
            wheelSensitivity: 0.2,
            layout: ACTIVE_LAYOUT,
        });

        cy.on('tap', 'node', evt => setSelectedId(evt.target.id()));
        cy.on('dbltap', 'node', evt => navigate(`/admin/parameters/${evt.target.id()}/edit`));
        cy.on('tap', evt => { if (evt.target === cy) setSelectedId(null); });

        const resizeObserver = new ResizeObserver(() => cy.resize());
        resizeObserver.observe(containerRef.current);
        if (legendRef.current) resizeObserver.observe(legendRef.current);

        const themeObserver = new MutationObserver(() => cy.style().update());
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

        cyRef.current = cy;
        return () => { resizeObserver.disconnect(); themeObserver.disconnect(); cy.destroy(); cyRef.current = null; };
    }, [graph, navigate]);

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.batch(() => {
            cy.nodes().removeClass('val-plus val-minus val-zero val-question val-unset');

            if (!langValues) return;

            const finalById = {};
            (langValues.nodes || []).forEach(node => { finalById[node.id] = node.final; });

            cy.nodes().forEach(node => {
                const value = finalById[node.id()];
                if (value === '+') node.addClass('val-plus');
                else if (value === '-') node.addClass('val-minus');
                else if (value === '0') node.addClass('val-zero');
                else if (value === '?') node.addClass('val-question');
                else node.addClass('val-unset');
            });
        });
    }, [langValues, graph]);

    const edgeSatisfiedById = useMemo(() => {
        const satisfiedById = {};
        if (!langValues) return satisfiedById;
        (langValues.edges || []).forEach(edge => {
            const edgeId = `${edge.source}__${edge.negated ? 'n' : ''}${edge.sign}__${edge.target}`;
            satisfiedById[edgeId] = edge.satisfied;
        });
        return satisfiedById;
    }, [langValues]);

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.batch(() => {
            cy.elements().removeClass('focus up down dimmed chain-incoming chain-outgoing unsatisfied');
            if (!selectedId) return;

            const node = cy.getElementById(selectedId);
            if (!node || node.empty()) return;

            const up = node.incomers('node');
            const down = node.outgoers('node');
            const incoming = node.incomers('edge');
            const outgoing = node.outgoers('edge');
            const chainNodes = up.union(down).union(node);
            const chainEdges = incoming.union(outgoing);

            node.addClass('focus');
            up.addClass('up');
            down.addClass('down');
            incoming.addClass('chain-incoming');
            outgoing.addClass('chain-outgoing');

            if (langValues) {
                chainEdges.forEach(edge => {
                    if (edgeSatisfiedById[edge.id()] === false) edge.addClass('unsatisfied');
                });
            }

            cy.nodes().not(chainNodes).addClass('dimmed');
            cy.edges().not(chainEdges).addClass('dimmed');
        });
    }, [selectedId, langValues, graph, edgeSatisfiedById]);

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        const query = search.trim().toLowerCase();
        const matches = (data) => {
            if (filters.schema && data.schema !== filters.schema) return false;
            if (filters.param_type && data.ptype !== filters.param_type) return false;
            if (filters.level && data.level !== filters.level) return false;
            return true;
        };

        cy.batch(() => {
            cy.nodes().removeClass('hidden');
            cy.edges().removeClass('hidden');

            cy.nodes().forEach(node => {
                if (!matches(node.data())) node.addClass('hidden');
            });
            cy.edges().forEach(edge => {
                if (edge.source().hasClass('hidden') || edge.target().hasClass('hidden')) {
                    edge.addClass('hidden');
                }
            });
        });

        if (query) {
            const hit = cy.nodes().filter(node =>
                !node.hasClass('hidden') && (
                    node.id().toLowerCase().includes(query) ||
                    (node.data('name') || '').toLowerCase().includes(query)
                )
            ).first();
            if (hit && hit.nonempty()) {
                cy.animate({ center: { eles: hit }, duration: 250 });
            }
        }
    }, [filters, search]);

    const chain = useMemo(() => {
        if (!selectedId || !graph) return null;
        const nodeById = new Map(graph.nodes.map(node => [node.id, node]));
        const node = nodeById.get(selectedId);
        if (!node) return null;
        const groupByNeighbor = (edges, neighborIdOf) => {
            const byId = new Map();
            edges.forEach(edge => {
                const neighborId = neighborIdOf(edge);
                const entry = byId.get(neighborId) || { id: neighborId, name: nodeById.get(neighborId)?.name, edges: [] };
                entry.edges.push({ id: edge.id, sign: edgeSignLabel(edge) });
                byId.set(neighborId, entry);
            });
            return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
        };
        return {
            id: node.id,
            label: node.label,
            name: node.name,
            condition: node.condition,
            up: groupByNeighbor(graph.edges.filter(edge => edge.target === selectedId), edge => edge.source),
            down: groupByNeighbor(graph.edges.filter(edge => edge.source === selectedId), edge => edge.target),
        };
    }, [selectedId, graph]);

    const finalValueOf = (id) => finalValuesRef.current[id] || null;

    const jumpTo = useCallback((id) => {
        const cy = cyRef.current;
        if (!cy) return;
        const node = cy.getElementById(id);
        if (!node || node.empty()) return;
        cy.animate({ center: { eles: node }, zoom: Math.max(cy.zoom(), 1.2), duration: 300 });
        setSelectedId(id);
    }, []);

    const reload = () => {
        fetchGraph();
        if (selectedLang) {
            api.get('/api/admin/parameters/graph/lang-values', {
                params: { lang: selectedLang, include_inactive: includeInactive },
            }).then(res => {
                setLangValues(res.data);
                const finalById = {};
                (res.data.nodes || []).forEach(node => { finalById[node.id] = node.final; });
                finalValuesRef.current = finalById;
            }).catch(() => {});
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minHeight: 'calc(100vh - 8rem)' }}>
            <header style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Workflow size={22} />
                <h2 style={{ margin: 0 }}>Parameters Graph</h2>
                <span className="muted small" style={{ marginLeft: '0.5rem' }}>
                    Implicational dependencies between parameters. Click a node to inspect its chain;
                    double-click to open it for editing.
                </span>
            </header>

            <div className="card" style={{ padding: '0.6rem 0.8rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Language
                        <select value={selectedLang} onChange={e => setSelectedLang(e.target.value)} style={{ minWidth: 160 }}>
                            <option value="">— none —</option>
                            {langOptions.map(lang => (
                                <option key={lang.id} value={lang.id}>{lang.id} — {lang.name}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Schema
                        <select value={filters.schema} onChange={e => setFilters(prev => ({ ...prev, schema: e.target.value }))}>
                            <option value="">All</option>
                            {options.schemas.map(schema => <option key={schema} value={schema}>{schema}</option>)}
                        </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Type
                        <select value={filters.param_type} onChange={e => setFilters(prev => ({ ...prev, param_type: e.target.value }))}>
                            <option value="">All</option>
                            {options.types.map(type => <option key={type} value={type}>{type}</option>)}
                        </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Level
                        <select value={filters.level} onChange={e => setFilters(prev => ({ ...prev, level: e.target.value }))}>
                            <option value="">All</option>
                            {options.levels.map(level => <option key={level} value={level}>{level}</option>)}
                        </select>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.85rem' }}>
                        <input type="checkbox" checked={includeInactive} onChange={e => setIncludeInactive(e.target.checked)} />
                        Show inactive
                    </label>

                    <div style={{ flex: 1 }} />

                    <div style={{ position: 'relative' }}>
                        <Search size={14} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                        <input
                            type="search"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Search ID or name..."
                            style={{ paddingLeft: 28, minWidth: 220 }}
                        />
                    </div>

                    <button
                        type="button"
                        className="btn"
                        onClick={() => { const cy = cyRef.current; if (cy) cy.animate({ fit: { eles: cy.elements(), padding: 30 }, duration: 350 }); }}
                        title="Fit all nodes in view"
                    >
                        <Maximize2 size={14} /> Fit all
                    </button>
                    <button type="button" className="btn" onClick={reload} title="Reload">
                        <RotateCcw size={14} /> Reload
                    </button>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: '0.75rem', flex: 1, minHeight: 500 }}>
                <div className="card" style={{ position: 'relative', minHeight: 500, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <Legend ref={legendRef} hasLang={!!selectedLang} />
                    {loading && (
                        <div className="muted" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                            Loading graph...
                        </div>
                    )}
                    {error && (
                        <div className="alert alert-error" style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 2 }}>
                            {error}
                        </div>
                    )}
                    <div ref={containerRef} style={{ width: '100%', flex: 1, minHeight: 500 }} />
                </div>

                <SidePanel
                    chain={chain}
                    finalValueOf={finalValueOf}
                    onJump={jumpTo}
                    langValues={langValues}
                    edgeSatisfiedById={edgeSatisfiedById}
                />
            </div>
        </div>
    );
}

// fuori da Legend per non ricrearli a ogni render
const Item = ({ swatch, label }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.72rem' }}>
        {swatch}
        <span>{label}</span>
    </div>
);
const colorBox = (color, border) => (
    <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 3, background: color, border: `1px solid ${border || color}` }} />
);
const lineBox = (color, dashed) => (
    <span style={{ display: 'inline-block', width: 22, height: 0, borderTop: `2px ${dashed ? 'dashed' : 'solid'} ${color}` }} />
);

function Legend({ hasLang, ref }) {
    return (
        <div ref={ref} style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem 1rem',
            padding: '0.5rem 0.75rem', background: 'var(--surface)',
        }}>
            {hasLang && (
                <>
                    <strong style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>VALUE</strong>
                    <Item swatch={colorBox(VALUE_COLORS['+'].bg)} label="+" />
                    <Item swatch={colorBox(VALUE_COLORS['-'].bg)} label="−" />
                    <Item swatch={colorBox(VALUE_COLORS['0'].bg)} label="0" />
                    <Item swatch={colorBox(VALUE_COLORS['?'].bg)} label="?" />
                    <Item swatch={colorBox(VALUE_COLORS.unset.bg, VALUE_COLORS.unset.border)} label="unset" />
                </>
            )}
            <strong style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: hasLang ? '0.75rem' : 0 }}>CHAIN (on click)</strong>
            <Item swatch={colorBox('transparent', 'var(--text)')} label="selected" />
            <Item swatch={lineBox(CHAIN_COLOR)} label="linked" />
            {hasLang && <Item swatch={lineBox('var(--text-muted)', true)} label="dashed = not satisfied" />}
        </div>
    );
}

function SidePanel({ chain, finalValueOf, onJump, langValues, edgeSatisfiedById }) {
    const finalForSelected = chain && langValues
        ? (langValues.nodes || []).find(node => node.id === chain.id)
        : null;

    return (
        <div className="card" style={{ padding: 'var(--form-box-pad, 0.7rem 0.9rem)', overflow: 'auto', minHeight: 0 }}>
            <h4 style={{ margin: '0 0 0.4rem', fontSize: '0.85rem' }}>
                {chain ? `Selected: ${chain.label}` : 'No node selected'}
            </h4>
            {!chain && <p className="muted small" style={{ margin: 0 }}>Click a node in the graph to see its dependency chain.</p>}
            {chain && finalForSelected && (
                <div style={{ marginBottom: '0.4rem', fontSize: '0.78rem' }}>
                    <span className="muted">Final value: </span>
                    <strong>{finalForSelected.final === 'unset' ? '—' : finalForSelected.final}</strong>
                    {finalForSelected.condition_satisfied != null && (
                        <span className="muted" style={{ marginLeft: '0.6rem' }}>
                            condition {finalForSelected.condition_satisfied ? 'satisfied' : 'not satisfied'}
                        </span>
                    )}
                </div>
            )}
            {chain && (
                <ChainDiagram
                    chain={chain}
                    finalValueOf={finalValueOf}
                    hasLang={!!langValues}
                    edgeSatisfiedById={edgeSatisfiedById}
                    onJump={onJump}
                />
            )}
            {chain?.condition && (
                <div style={{ marginTop: '0.6rem', fontSize: '0.75rem' }}>
                    <span className="muted">Condition: </span>
                    <code>{chain.condition}</code>
                </div>
            )}
        </div>
    );
}

const DIAGRAM = { width: 340, boxW: 64, boxH: 26, rowH: 36 };

function ChainDiagram({ chain, finalValueOf, hasLang, edgeSatisfiedById, onJump }) {
    const markerId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const { width, boxW, rowH } = DIAGRAM;
    const rows = Math.max(chain.up.length, chain.down.length, 1);
    const height = rows * rowH;
    const centerX = (width - boxW) / 2;
    const centerY = height / 2;
    const rightX = width - boxW;
    const rowY = (count, index) => centerY + (index - (count - 1) / 2) * rowH;

    const colorsOf = (id) => {
        if (!hasLang) return { bg: 'var(--surface-2)', text: 'var(--text)' };
        return VALUE_COLORS[finalValueOf(id)] || VALUE_COLORS.unset;
    };
    const signOf = (group) => group.edges.map(edge => edge.sign).join(' / ');
    const isUnsatisfied = (group) => hasLang && group.edges.every(edge => edgeSatisfiedById[edge.id] === false);

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                <strong>Antecedents</strong>
                <strong>Consequents</strong>
            </div>
            <svg width="100%" viewBox={`0 -4 ${width} ${height + 8}`} style={{ display: 'block' }}>
                <defs>
                    <marker id={markerId} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                        <path d="M0,0 L10,5 L0,10 z" fill={CHAIN_COLOR} />
                    </marker>
                </defs>

                {chain.up.map((group, index) => (
                    <DiagramArrow
                        key={`up-${group.id}`}
                        from={[boxW, rowY(chain.up.length, index)]}
                        to={[centerX - 1, centerY]}
                        marker={`url(#${markerId})`}
                        label={signOf(group)}
                        labelAt={0.4}
                        dashed={isUnsatisfied(group)}
                    />
                ))}
                {chain.down.map((group, index) => (
                    <DiagramArrow
                        key={`down-${group.id}`}
                        from={[centerX + boxW, centerY]}
                        to={[rightX - 1, rowY(chain.down.length, index)]}
                        marker={`url(#${markerId})`}
                        label={signOf(group)}
                        labelAt={0.6}
                        dashed={isUnsatisfied(group)}
                    />
                ))}

                {chain.up.length === 0 && <DiagramEmpty x={boxW / 2} y={centerY} />}
                {chain.down.length === 0 && <DiagramEmpty x={rightX + boxW / 2} y={centerY} />}

                {chain.up.map((group, index) => (
                    <DiagramBox
                        key={group.id}
                        x={0} y={rowY(chain.up.length, index)}
                        id={group.id} name={group.name}
                        colors={colorsOf(group.id)} stroke={CHAIN_COLOR}
                        onClick={() => onJump(group.id)}
                    />
                ))}
                <DiagramBox
                    x={centerX} y={centerY}
                    id={chain.id} name={chain.name}
                    colors={colorsOf(chain.id)} stroke="var(--text)" strokeWidth={3}
                />
                {chain.down.map((group, index) => (
                    <DiagramBox
                        key={group.id}
                        x={rightX} y={rowY(chain.down.length, index)}
                        id={group.id} name={group.name}
                        colors={colorsOf(group.id)} stroke={CHAIN_COLOR}
                        onClick={() => onJump(group.id)}
                    />
                ))}
            </svg>
        </div>
    );
}

function DiagramBox({ x, y, id, name, colors, stroke, strokeWidth = 2, onClick }) {
    const { boxW, boxH } = DIAGRAM;
    return (
        <g onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
            <title>{name ? `${id} — ${name}` : id}</title>
            <rect x={x} y={y - boxH / 2} width={boxW} height={boxH} rx={6} style={{ fill: colors.bg, stroke, strokeWidth }} />
            <text x={x + boxW / 2} y={y} textAnchor="middle" dominantBaseline="central" style={{ fontSize: 13, fontWeight: 700, fill: colors.text }}>
                {id}
            </text>
        </g>
    );
}

function DiagramArrow({ from, to, marker, label, labelAt, dashed }) {
    const [x1, y1] = from;
    const [x2, y2] = to;
    return (
        <g opacity={dashed ? 0.55 : 1}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={CHAIN_COLOR} strokeWidth={2} strokeDasharray={dashed ? '5 4' : undefined} markerEnd={marker} />
            <text
                x={x1 + (x2 - x1) * labelAt}
                y={y1 + (y2 - y1) * labelAt}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ fontSize: 11, fontWeight: 700, fill: 'var(--text)', stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke' }}
            >
                {label}
            </text>
        </g>
    );
}

function DiagramEmpty({ x, y }) {
    return (
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" style={{ fontSize: 12, fill: 'var(--text-muted)' }}>—</text>
    );
}
