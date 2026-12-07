import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Button from '../components/Button';
import Card from '../components/Card';
import FormField from '../components/FormField';
import { passwordStrength, validateRegisterForm } from '../utils/validation';

const EMPTY_FORM = { name: '', email: '', password: '', confirmPassword: '', role: 'member' };
const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

function RegisterPage() {
  const { register, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) return <Navigate to="/workouts" replace />;

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const found = validateRegisterForm(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const created = await register(form);
      navigate(created.role === 'coach' ? '/coach' : '/workouts', { replace: true });
    } catch (error) {
      setFormError(error.message);
      setErrors(error.fields || {});
      setSubmitting(false);
    }
  };

  const strength = passwordStrength(form.password);

  return (
    <div className="auth">
      <Card title="Create your account" className="auth__card">
        <form onSubmit={handleSubmit} noValidate aria-busy={submitting}>
          <FormField
            label="Name"
            autoComplete="name"
            maxLength={50}
            value={form.name}
            onChange={update('name')}
            error={errors.name}
          />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={form.email}
            onChange={update('email')}
            error={errors.email}
          />
          <FormField
            label="Password"
            type="password"
            autoComplete="new-password"
            maxLength={128}
            value={form.password}
            onChange={update('password')}
            hint="At least 8 characters, with a letter and a number"
            error={errors.password}
          />
          {form.password && (
            <div className="strength" aria-live="polite">
              <div className={`strength__bar strength__bar--${strength}`} aria-hidden="true" />
              <span className="strength__label">Strength: {STRENGTH_LABELS[strength]}</span>
            </div>
          )}
          <FormField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            maxLength={128}
            value={form.confirmPassword}
            onChange={update('confirmPassword')}
            error={errors.confirmPassword}
          />
          <fieldset className="field role-picker">
            <legend className="field__label">I am a…</legend>
            {['member', 'coach'].map((role) => (
              <label key={role} className="role-picker__option">
                <input
                  type="radio"
                  name="role"
                  value={role}
                  checked={form.role === role}
                  onChange={update('role')}
                />
                <span>{role === 'member' ? 'Gym member' : 'Coach'}</span>
              </label>
            ))}
          </fieldset>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Button type="submit" className="btn--block" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Sign up'}
          </Button>
        </form>
        <p className="auth__switch">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </Card>
    </div>
  );
}

export default RegisterPage;
