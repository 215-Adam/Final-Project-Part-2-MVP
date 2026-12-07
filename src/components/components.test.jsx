import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Button from './Button';
import Card from './Card';
import FormField from './FormField';
import NoticeBanner from './NoticeBanner';
import PageHeader from './PageHeader';
import WorkoutCard from './WorkoutCard';
import { EmptyState, ErrorMessage, LoadingSpinner } from './StatusMessage';
import { useAuth } from '../contexts/AuthContext';
import { MEMBER, mockAuth, renderWithProviders } from '../test/utils';

afterEach(() => vi.useRealTimers());

describe('Button', () => {
  it('defaults to type="button" and applies variant/size classes', () => {
    render(
      <Button variant="ghost" size="sm">
        Go
      </Button>
    );
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('btn', 'btn--ghost', 'btn--sm');
  });

  it('passes extra props through and handles clicks', async () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} aria-label="Save it" type="submit">
        Save
      </Button>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save it' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Card and PageHeader', () => {
  it('renders title, actions and children, and the chosen element', () => {
    const { container } = render(
      <Card title="Stats" actions={<button type="button">Edit</button>} as="article">
        <p>Body</p>
      </Card>
    );
    expect(container.querySelector('article.card')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Stats' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('omits the header when there is no title or actions', () => {
    const { container } = render(<Card>Only body</Card>);
    expect(container.querySelector('.card__header')).toBeNull();
  });

  it('renders PageHeader subtitle and actions', () => {
    render(
      <PageHeader title="Title" subtitle="Sub">
        <span>Action</span>
      </PageHeader>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Title' })).toBeInTheDocument();
    expect(screen.getByText('Sub')).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();
  });
});

describe('FormField', () => {
  it('links the label, hint and error to the input for screen readers', () => {
    render(<FormField label="Email" hint="We never share it" error="Required" value="" onChange={() => {}} />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('We never share it Required');
  });

  it('supports a custom control through a render prop', () => {
    render(
      <FormField label="Role">
        {(id, describedBy) => (
          <select id={id} aria-describedby={describedBy}>
            <option>Coach</option>
          </select>
        )}
      </FormField>
    );
    expect(screen.getByLabelText('Role').tagName).toBe('SELECT');
  });
});

describe('StatusMessage components', () => {
  it('renders loading, error with retry, and empty states', async () => {
    const onRetry = vi.fn();
    render(
      <>
        <LoadingSpinner />
        <ErrorMessage message="Boom" onRetry={onRetry} />
        <EmptyState title="Nothing here">
          <p>Add something</p>
        </EmptyState>
      </>
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
  });

  it('hides the retry button when no handler is given', () => {
    render(<ErrorMessage message="Nope" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('WorkoutCard', () => {
  const workout = {
    id: 'w1',
    name: 'Leg Day',
    ownerEmail: 'm@x.co',
    assignedBy: 'Carlos Coach',
    createdAt: '2026-01-01',
    exercises: [{ exerciseId: 1, name: 'Squat', category: 'Legs' }],
    logs: [{ id: 's1', date: '2026-02-03T10:00:00.000Z', entries: [] }],
  };

  it('shows counts, the coach badge, and only shows Delete when allowed', async () => {
    const onDelete = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <WorkoutCard workout={workout} />
      </MemoryRouter>
    );
    expect(screen.getByText(/1 exercise · 1 session logged/)).toBeInTheDocument();
    expect(screen.getByText('From Carlos Coach')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <WorkoutCard workout={workout} onDelete={onDelete} />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('w1');
  });
});

describe('NoticeBanner', () => {
  function Trigger({ type, text }) {
    const { showNotice } = useAuth();
    return (
      <button type="button" onClick={() => showNotice(type, text)}>
        trigger
      </button>
    );
  }

  it('auto-dismisses success messages after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockAuth(MEMBER);
    renderWithProviders(
      <>
        <NoticeBanner />
        <Trigger type="success" text="Saved!" />
      </>
    );
    act(() => screen.getByRole('button', { name: 'trigger' }).click());
    expect(screen.getByRole('status')).toHaveTextContent('Saved!');
    act(() => {
      vi.advanceTimersByTime(6100);
    });
    expect(screen.queryByText('Saved!')).not.toBeInTheDocument();
  });

  it('keeps errors until dismissed, as an alert', async () => {
    mockAuth(MEMBER);
    renderWithProviders(
      <>
        <NoticeBanner />
        <Trigger type="error" text="Session expired" />
      </>
    );
    await userEvent.click(screen.getByRole('button', { name: 'trigger' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Session expired');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Header mobile menu', () => {
  it('toggles aria-expanded and closes when a link is chosen', async () => {
    mockAuth(null);
    const { default: Header } = await import('./Header');
    renderWithProviders(<Header />);
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('link', { name: 'Exercises' }));
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
  });
});
