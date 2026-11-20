export const sameValue = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

export const mergeFields = (base, mine, theirs, fields, same = sameValue) => {
    const merged = { ...theirs };
    const conflicts = [];
    fields.forEach(field => {
        if (same(mine[field], base[field])) return;
        if (!same(theirs[field], base[field]) && !same(mine[field], theirs[field])) {
            conflicts.push(field);
        }
        merged[field] = mine[field];
    });
    return { merged, conflicts };
};

export const changedLabels = (initial, current, labels) => {
    if (!initial) return [];
    const result = [];
    Object.entries(labels).forEach(([field, label]) => {
        if (!sameValue(current[field], initial[field]) && !result.includes(label)) {
            result.push(label);
        }
    });
    return result;
};
