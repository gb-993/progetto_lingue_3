import DOMPurify from 'dompurify';

// pulisce l'HTML prima di mostrarlo, anche quello degli admin
export function sanitizeHtml(html) {
    return DOMPurify.sanitize(html || '');
}

export const hasRealText = (html) => (html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
