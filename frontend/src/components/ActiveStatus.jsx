export function ActiveLabel({ isActive }) {
    return (
        <span style={{ color: isActive ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>
            {isActive ? 'Active' : 'Disabled'}
        </span>
    );
}

export default function ActiveStatus({ isActive, children }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <ActiveLabel isActive={isActive} />
            {children}
        </div>
    );
}
