import { AccountStatus } from '../auth/schemas/user.schema';
import { isPublicContentAuthorVisible, publicAuthorLabel } from './deactivation-integration';

describe('account-deactivation content integration helpers', () => {
  it('hides deactivated authors from public posts and itinerary views', () => {
    expect(isPublicContentAuthorVisible(AccountStatus.Deactivated)).toBe(false);
    expect(isPublicContentAuthorVisible(AccountStatus.Active)).toBe(true);
    expect(isPublicContentAuthorVisible(AccountStatus.Suspended)).toBe(true);
  });

  it('keeps comment and review records while presenting a deleted-user label', () => {
    expect(publicAuthorLabel('Amina Hassan', AccountStatus.Deactivated)).toBe('Deleted user');
    expect(publicAuthorLabel('Amina Hassan', AccountStatus.Active)).toBe('Amina Hassan');
  });
});
