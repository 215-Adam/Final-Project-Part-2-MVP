import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Button from '../components/Button';
import Card from '../components/Card';
import FormField from '../components/FormField';
import { safeRedirect } from '../utils/sanitize';
import { validateLoginForm } from '../utils/validation';

function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) return <Navigate to="/workouts" replace />;

  const update = (field) => (event) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const found = validateLoginForm(values);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await login(values.email, values.password);
      navigate(safeRedirect(location.state?.from), { replace: true });
    } catch (error) {
      setFormError(error.message);
      setErrors(error.fields || {});
      setValues((prev) => ({ ...prev, password: '' }));
      setSubmitting(false);
    }
  };

  return (
    <div className="auth">
      <Card title="Log in" className="auth__card">
        <form onSubmit={handleSubmit} noValidate aria-busy={submitting}>
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={values.email}
            onChange={update('email')}
            error={errors.email}
            required
          />
          <FormField
            label="Password"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            value={values.password}
            onChange={update('password')}
            error={errors.password}
            required
          />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Button type="submit" className="btn--block" disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>
        <p className="auth__switch">
          New to GymLog? <Link to="/register">Create an account</Link>
        </p>
        <p className="field__hint">
          Demo: member@gymlog.test / member123 · coach@gymlog.test / coach123
        </p>
      </Card>
    </div>
  );
}

export default LoginPage;
