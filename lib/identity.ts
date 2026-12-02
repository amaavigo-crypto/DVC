import type { Person } from './model';

interface ClerkAccount {
  publicMetadata: Record<string, unknown>;
  primaryEmailAddressId: string | null;
  emailAddresses: { id: string; emailAddress: string; verification: { status: string } | null }[];
}

export function verifiedPrimaryEmail(account: Omit<ClerkAccount, 'publicMetadata'>) {
  const primary = account.emailAddresses.find(({ id }) => id === account.primaryEmailAddressId);
  return primary?.verification?.status === 'verified' ? primary.emailAddress.trim().toLowerCase() : null;
}

export function invitationMatches(person: Person, account: ClerkAccount) {
  return person.active && !person.platform && !!person.companyId && person.invitationPending === true &&
    account.publicMetadata.dvcUserId === person._id && verifiedPrimaryEmail(account) === person.email;
}
