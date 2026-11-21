import { compareText } from './search';

const distinctSorted = (values) => [...new Set(values.filter(Boolean))].sort(compareText);
const inSelection = (selected, value) => selected.length === 0 || selected.includes(value);

export function familyOptionsFor(languages, filters, topKey, allFamilies = []) {
    if (filters.top_family.length === 0) return allFamilies;
    return distinctSorted(languages
        .filter(lang => filters.top_family.includes(lang[topKey]))
        .map(lang => lang.family));
}

export function groupOptionsFor(languages, filters, topKey, allGroups = []) {
    if (filters.top_family.length === 0 && filters.family.length === 0) return allGroups;
    return distinctSorted(languages
        .filter(lang => inSelection(filters.top_family, lang[topKey]) && inSelection(filters.family, lang.family))
        .map(lang => lang.grp));
}

export function withFamilyFilter(languages, prev, name, values, topKey) {
    const next = { ...prev, [name]: values };
    if (name === 'top_family' && values.length > 0) {
        const allowedFamilies = new Set(familyOptionsFor(languages, next, topKey));
        next.family = prev.family.filter(family => allowedFamilies.has(family));
    }
    if ((name === 'top_family' || name === 'family') && (next.top_family.length > 0 || next.family.length > 0)) {
        const allowedGroups = new Set(groupOptionsFor(languages, next, topKey));
        next.grp = prev.grp.filter(group => allowedGroups.has(group));
    }
    return next;
}
