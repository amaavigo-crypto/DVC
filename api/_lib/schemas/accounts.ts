/**
 * Accounts and multi-organisation. An account is the customer who buys a plan; it owns one or more organisations
 * (the `companies` records). People can be transferred between the organisations of one account.
 * Account-level records have no `companyId`: they belong to the account, not to one organisation.
 */
import { collection, defineSchema, oneOf, reqNum, reqStr, Mixed } from './helpers.js';

export const accounts = {
  accounts: collection(
    'The customer account. Id is `acc_<first companyId>`. Plan, modules and the organisation limit set here apply to every organisation of the account. `groupAdminUids` may switch between organisations and act as administrator in each.',
    defineSchema({
      id: String,
      name: reqStr,
      ownerEmail: String,
      orgLimit: reqNum, // how many organisations the account may hold
      plan: String,
      modules: [String],
      groupAdminUids: [String],
      createdAt: String,
      updatedAt: String,
    }),
  ),

  accountAudit: collection(
    'Audit trail of account-level actions (organisation created).',
    defineSchema({ accountId: reqStr, action: reqStr, by: String, at: String, companyId: String, to: String, requested: Number, moved: Number, copiedFrom: String }, [[{ accountId: 1, at: -1 }]]),
  ),

};
