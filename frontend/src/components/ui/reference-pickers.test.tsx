import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CityPicker, CountryMultiPicker } from './reference-pickers';
import type { ReferenceCatalog } from '../../types/reference-data';

const catalog: ReferenceCatalog = {
  countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'DE', name: 'Germany', currency: 'EUR' }],
  cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'berlin', name: 'Berlin', country_code: 'DE' }],
  attractions: [],
};

describe('reference pickers', () => {
  it('filters cities by country and explains when the origin city cannot be selected', () => {
    render(<CityPicker catalog={catalog} countryCode="EG" excludeCityId="cairo" value="" onChange={vi.fn()} />);
    const input = screen.getByRole('combobox', { name: 'City' });
    fireEvent.focus(input);
    expect(screen.getByRole('option', { name: /Cairo, Egypt/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Choose a different destination city.')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Berlin, Germany/ })).not.toBeInTheDocument();
  });

  it('adds canonical countries and lets the user remove one by its readable name', () => {
    const onChange = vi.fn();
    const { rerender } = render(<CountryMultiPicker catalog={catalog} values={[]} onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Add a country' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Germany' } });
    fireEvent.click(screen.getByRole('option', { name: /Germany/ }));
    expect(onChange).toHaveBeenCalledWith(['DE']);
    rerender(<CountryMultiPicker catalog={catalog} values={['DE']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Germany' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});
