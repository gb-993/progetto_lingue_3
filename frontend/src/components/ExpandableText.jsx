import { useState } from 'react';

const truncateWords = (text, n) => {
    const words = text.split(/\s+/);
    return words.length <= n ? text : words.slice(0, n).join(' ') + '…';
};

export default function ExpandableText({ text, words }) {
    const [open, setOpen] = useState(false);
    if (!text) return <span className="muted">—</span>;
    const short = truncateWords(text, words);
    if (short === text) return <span>{text}</span>;
    return (
        <button
            type="button"
            className="expandable-text"
            onClick={(e) => {
                e.stopPropagation();
                setOpen(o => !o);
            }}
            title={open ? 'Click to collapse' : 'Click to expand'}
        >
            {open ? text : short}
            <span className="expandable-text__caret" aria-hidden="true">{open ? '▲' : '▼'}</span>
        </button>
    );
}
