import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invitationMatches, verifiedPrimaryEmail } from '../lib/identity';
import type { Person } from '../lib/model';

const person: Person = {
  _id: 'dvc-user', name: 'Reader', email: 'reader@example.test', platform: false,
  companyId: 'company-a', departmentId: null, roles: ['reader'], active: true, invitationPending: true,
};
const account = {
  primaryEmailAddressId: 'primary',
  emailAddresses: [{ id: 'primary', emailAddress: 'Reader@example.test', verification: { status: 'verified' } }],
  publicMetadata: { dvcUserId: person._id },
};

test('an accepted invitation binds the pending DVC member with a verified email', () => {
  assert.equal(verifiedPrimaryEmail(account), person.email);
  assert.equal(invitationMatches(person, account), true);
});

test('an email match alone, an unverified email, or a secondary email cannot bind the invitation', () => {
  assert.equal(invitationMatches(person, { ...account, publicMetadata: {} }), false);
  assert.equal(invitationMatches(person, { ...account, publicMetadata: { dvcUserId: 'another-id' } }), false);
  assert.equal(invitationMatches(person, { ...account, primaryEmailAddressId: 'different' }), false);
  assert.equal(invitationMatches(person, { ...account, emailAddresses: [{ ...account.emailAddresses[0], verification: null }] }), false);
  assert.equal(invitationMatches(person, { ...account, emailAddresses: [{ ...account.emailAddresses[0], emailAddress: 'other@example.test' }] }), false);
});

test('used invitations, inactive users and platform administrators cannot be claimed', () => {
  assert.equal(invitationMatches({ ...person, invitationPending: false }, account), false);
  assert.equal(invitationMatches({ ...person, active: false }, account), false);
  assert.equal(invitationMatches({ ...person, platform: true }, account), false);
});
