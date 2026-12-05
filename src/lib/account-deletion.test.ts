import { PRODUCT_CONFIG } from './product-config';
import {
  deletionOnSignIn,
  isMissingRpc,
  purgeIsEnabled,
  rpcListed,
} from './account-deletion';
import { signUpUserData } from './auth-actions';

describe('account deletion', () => {
  test('the permanent purge is off unless the flag is turned on', () => {
    expect(PRODUCT_CONFIG.accountPurgeEnabled).toBe(false);
    expect(PRODUCT_CONFIG.accountDeleteGraceDays).toBe(30);
    expect(purgeIsEnabled(false)).toBe(false);
    expect(purgeIsEnabled(true)).toBe(true);
  });

  test('a missing deletion RPC is recognized, and sign-in asks before restoring', () => {
    expect(isMissingRpc({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true);
    expect(isMissingRpc({ message: 'permission denied' })).toBe(false);
    expect(rpcListed({ paths: { '/rpc/request_account_deletion': {} } }, 'request_account_deletion')).toBe(
      true,
    );
    expect(rpcListed({ paths: { '/profiles': {} } }, 'request_account_deletion')).toBe(false);
    expect(deletionOnSignIn(true)).toBe('ask');
    expect(deletionOnSignIn(false)).toBe('enter');
  });

  test('sign-up stores the age confirmation and never a birthdate', () => {
    const data = signUpUserData({ username: 'dolev', displayName: 'Dolev' });
    expect(data).toEqual({
      username: 'dolev',
      age_confirmed_16: true,
      display_name: 'Dolev',
    });
    expect(Object.keys(data).join(' ')).not.toMatch(/birth|dob|date/i);
  });
});
