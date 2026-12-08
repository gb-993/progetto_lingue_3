function languagePagePath(langId, page, { param, question } = {}) {
    const query = new URLSearchParams();
    if (param) query.set('param', param);
    if (question) query.set('question', question);
    const queryString = query.toString();
    return `/languages/${langId}/${page}${queryString ? `?${queryString}` : ''}`;
}

export const languageDataPath = (langId, target) => languagePagePath(langId, 'data', target);
export const languageDebugPath = (langId, param) => languagePagePath(langId, 'debug', { param });
