// colori di react-select presi dal tema (per il dark mode)

const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        background: 'var(--surface)',
        borderColor: state.isFocused ? 'var(--brand, var(--link))' : 'var(--border)',
        boxShadow: state.isFocused ? '0 0 0 1px var(--brand, var(--link))' : 'none',
        ':hover': { borderColor: 'var(--border)' },
    }),
    menu: (base) => ({
        ...base,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
    }),
    menuList: (base) => ({ ...base, background: 'var(--surface)' }),
    option: (base, state) => ({
        ...base,
        background: state.isSelected
            ? 'var(--surface-2)'
            : state.isFocused ? 'var(--surface-2)' : 'var(--surface)',
        color: 'var(--text)',
        cursor: 'pointer',
    }),
    singleValue: (base) => ({ ...base, color: 'var(--text)' }),
    multiValue: (base) => ({ ...base, background: 'var(--surface-2)', border: '1px solid var(--border)' }),
    multiValueLabel: (base) => ({ ...base, color: 'var(--text)' }),
    multiValueRemove: (base) => ({ ...base, color: 'var(--text-muted)', ':hover': { background: 'var(--bad)', color: '#fff' } }),
    groupHeading: (base) => ({ ...base, color: 'var(--text-muted)' }),
    loadingMessage: (base) => ({ ...base, color: 'var(--text-muted)' }),
    input: (base) => ({ ...base, color: 'var(--text)' }),
    placeholder: (base) => ({ ...base, color: 'var(--text-muted)' }),
    dropdownIndicator: (base) => ({ ...base, color: 'var(--text-muted)' }),
    indicatorSeparator: (base) => ({ ...base, background: 'var(--border)' }),
    noOptionsMessage: (base) => ({ ...base, color: 'var(--text-muted)' }),
    clearIndicator: (base) => ({ ...base, color: 'var(--text-muted)' }),
};

export const compactSelectStyles = {
    ...reactSelectStyles,
    control: (base, state) => ({
        ...reactSelectStyles.control(base, state),
        minHeight: 'calc(1.2em + 0.8rem + 2px)',
        fontSize: 'var(--fs-md)',
        borderRadius: '10px',
    }),
    valueContainer: (base) => ({ ...base, padding: '0 0.4rem' }),
    input: (base) => ({ ...reactSelectStyles.input(base), margin: 0, padding: 0 }),
    indicatorSeparator: (base) => ({ ...reactSelectStyles.indicatorSeparator(base), margin: '0.3rem 0' }),
    dropdownIndicator: (base) => ({ ...reactSelectStyles.dropdownIndicator(base), padding: '0 0.3rem' }),
    clearIndicator: (base) => ({ ...reactSelectStyles.clearIndicator(base), padding: '0 0.3rem' }),
    multiValue: (base) => ({ ...reactSelectStyles.multiValue(base), margin: '1px 2px' }),
    multiValueLabel: (base) => ({ ...reactSelectStyles.multiValueLabel(base), padding: '0 4px' }),
    menu: (base) => ({ ...reactSelectStyles.menu(base), fontSize: 'var(--fs-md)' }),
};

export default reactSelectStyles;
