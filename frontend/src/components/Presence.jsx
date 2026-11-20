export function PresencePill({ people, title }) {
    if (!people?.length) return null;
    return (
        <span title={title} className="presence-pill">
            <span className="presence-dot" aria-hidden="true" />
            {people.join(', ')} editing
        </span>
    );
}

export function PresenceDot({ presence, what = 'field' }) {
    if (!presence) return null;
    return (
        <span className="presence-here" title={`Working on this ${what} right now`}>
            <span className="presence-dot" aria-hidden="true" />
            <span>
                {presence.people.map((person, index) => (
                    <span key={`${person.name}-${index}`}>
                        {index > 0 && ', '}
                        {person.name}
                        {person.typing && <em> is typing…</em>}
                    </span>
                ))}
            </span>
        </span>
    );
}
