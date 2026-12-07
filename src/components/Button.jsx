/**
 * @typedef {Object} ButtonOwnProps
 * @property {'primary' | 'secondary' | 'ghost'} [variant] Visual style. Default 'primary'.
 * @property {'sm'} [size] Smaller button.
 * @property {'button' | 'submit' | 'reset'} [type] Default 'button' (never submits by accident).
 * @property {string} [className]
 * @property {import('react').ReactNode} children
 */

/**
 * Styled button. Other props (onClick, disabled, aria-*) go to the <button>.
 * @param {ButtonOwnProps & Omit<import('react').ButtonHTMLAttributes<HTMLButtonElement>, 'type'>} props
 */
function Button({ variant = 'primary', size, type = 'button', className = '', children, ...rest }) {
  const classes = ['btn', `btn--${variant}`, size ? `btn--${size}` : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}

export default Button;
