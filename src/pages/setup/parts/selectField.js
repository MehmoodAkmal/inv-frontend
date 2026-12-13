/**
 * useForm's field(name) props for the design-system Select (Radix), which
 * takes onValueChange instead of onChange. The rest (value, error, onBlur,
 * ref for focus) passes through.
 */
export const selectField = ({ onChange, ...rest }) => ({ ...rest, onValueChange: onChange });
