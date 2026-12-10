import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './page-header';

describe('PageHeader divider', () => {
  it('keeps a compact, consistent divider aligned with the title block by default', () => {
    const { container } = render(
      <PageHeader
        title="A deliberately long page heading that wraps on narrow screens"
        description="The divider stays tied to this content block, regardless of the available width."
        actions={<button type="button">Page action</button>}
      />,
    );

    const divider = container.querySelector('[aria-hidden="true"]');
    expect(screen.getByRole('heading', { name: /deliberately long page heading/i })).toBeInTheDocument();
    expect(divider).toHaveClass('w-24', 'border-dashed');
    expect(divider).not.toHaveClass('mx-auto');
  });

  it('centers the divider when the page header is centered', () => {
    const { container } = render(<PageHeader title="Access unavailable" centered />);

    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass('w-24', 'mx-auto');
  });
});
