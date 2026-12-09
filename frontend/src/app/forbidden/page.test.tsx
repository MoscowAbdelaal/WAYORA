import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ForbiddenPage from './page';

describe('ForbiddenPage', () => {
  it('centers the decorative divider beneath the centered access message', () => {
    const { container } = render(<ForbiddenPage />);

    expect(screen.getByText('This route is not on your map.')).toBeInTheDocument();
    expect(screen.getByText(/does not have access to this area/i)).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass('mx-auto');
  });
});
