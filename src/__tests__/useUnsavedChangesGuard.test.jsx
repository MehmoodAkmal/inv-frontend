import { StrictMode, useState } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useUnsavedChangesGuard } from '../forms';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function Page({ startDirty = true }) {
  const [dirty, setDirty] = useState(startDirty);
  const guard = useUnsavedChangesGuard({ when: dirty, onSave: async () => true });
  return (
    <div>
      <button type="button" onClick={() => setDirty((d) => !d)}>
        toggle
      </button>
      {guard.open && <p>asking</p>}
    </div>
  );
}

const renderStrict = (page = <Page />) =>
  render(
    <StrictMode>
      <BrowserRouter>
        <Where />
        <Routes>
          <Route path="/start" element={<p>Start page</p>} />
          <Route path="/form" element={page} />
        </Routes>
      </BrowserRouter>
    </StrictMode>
  );

const isSentinel = () => Boolean(window.history.state?.__unsavedGuard);

beforeEach(() => {
  window.history.replaceState({ idx: 0, key: 'start' }, '', '/start');
  window.history.pushState({ idx: 1, key: 'form' }, '', '/form');
});

describe('useUnsavedChangesGuard (Back button sentinel)', () => {
  it('under StrictMode, arming pushes exactly one history entry and keeps the URL, key and idx order', () => {
    const before = window.history.length;
    renderStrict();
    expect(window.history.length).toBe(before + 1);
    expect(window.history.state).toMatchObject({ key: 'form', idx: 2 });
    expect(isSentinel()).toBe(true);
    expect(window.location.pathname).toBe('/form');
  });

  it('does not push while clean, and drops the sentinel quietly once clean again', async () => {
    const before = window.history.length;
    renderStrict(<Page startDirty={false} />);
    expect(window.history.length).toBe(before);
    expect(isSentinel()).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
    expect(isSentinel()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
    // The silent back() lands on the real entry: no question, same page
    await waitFor(() => expect(isSentinel()).toBe(false));
    expect(window.history.state).toMatchObject({ key: 'form', idx: 1 });
    expect(screen.queryByText('asking')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/form');

    // Back now leaves at once
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/start'));
  });

  it('Back on a dirty page asks and re-arms, staying on the page', async () => {
    renderStrict();
    act(() => window.history.back());
    expect(await screen.findByText('asking')).toBeInTheDocument();
    expect(isSentinel()).toBe(true);
    expect(screen.getByTestId('where')).toHaveTextContent('/form');
  });
});
