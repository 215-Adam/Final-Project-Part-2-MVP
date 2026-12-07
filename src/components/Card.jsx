/**
 * @typedef {Object} CardProps
 * @property {import('react').ReactNode} [title] Heading shown at the top.
 * @property {import('react').ReactNode} [actions] Controls shown next to the title.
 * @property {import('react').ReactNode} children Card body.
 * @property {string} [className]
 * @property {'section' | 'article' | 'div'} [as] Element to render. Default 'section'.
 */

/**
 * Generic surface used across pages; content is passed as children.
 * @param {CardProps} props
 */
function Card({ title, actions, children, className = '', as = 'section' }) {
  const Tag = as;
  return (
    <Tag className={`card ${className}`}>
      {(title || actions) && (
        <div className="card__header">
          {title && <h2 className="card__title">{title}</h2>}
          {actions && <div className="card__actions">{actions}</div>}
        </div>
      )}
      <div className="card__body">{children}</div>
    </Tag>
  );
}

export default Card;
