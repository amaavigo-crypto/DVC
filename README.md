# DVC

Document Version Control is a standalone Next.js App Router application. It uses its own Clerk application and MongoDB database. MongoDB holds company and document records. GridFS stores the original bytes of each revision.

## Run locally

1. Use Node.js 22 or later and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Create a Clerk application for DVC, enable email sign-in, and turn on invite-only sign-up. Fill in the Clerk publishable key, secret key, and `APP_URL`. Use the exact browser origin for `APP_URL`, including the port during local development.
3. Set `MONGODB_URI` to a MongoDB replica set or Atlas cluster and choose a dedicated database. The app uses transactions for document publishing and client provisioning.
4. Create the first platform administrator in Clerk and ensure their primary email is verified. Set `DVC_PLATFORM_ADMIN_EMAIL` and run `npm run bootstrap`. This sets up the indexes and links the Clerk account to a platform administrator in MongoDB. `npm run bootstrap` without that email sets up the indexes only.
5. Run `npm run dev`, then sign in at `/login`. Platform administrators can create active clients from the Clients screen. Each client administrator can invite users and add departments.

Clerk sends the invitation email and handles sign-in and password resets. Invite links open `/accept-invite`. If Clerk cannot send the email or an invitation expires, use **Resend invitation**. DVC binds the Clerk identity only when the accepted invitation identifies the pending DVC user and the verified primary email matches.

## Document workflow

- An author creates a document and adds minor or major revisions. GridFS retains each original file and the server records its SHA-256 hash. The file size limit defaults to 25 MiB. Configure the reverse proxy and hosting platform to permit that size, or lower `DVC_MAX_UPLOAD_BYTES` to match the deployment.
- A reviewer approves, rejects, or requests a revision. A publisher publishes an approved latest revision. Publishing atomically supersedes the previous publication. Publishers can withdraw or expire a publication, and company administrators can archive or restore documents.
- A document can be published for the whole company or one department. Readers can open the current approved publication for their audience and acknowledge that specific version. Company administrators can record offline acknowledgements and export a report.
- Authorized users can compare text in DOCX, TXT, and Markdown files up to 2 MiB. Approved file types also include PDF, legacy Word, and video uploads. File downloads always pass the workspace and version access checks.
- Users can send policy suggestions. Reviewers and publishers can accept or decline them. The audit screen shows and exports the 200 most recent company events. The database retains the history beyond that window.

## Product boundaries

| Area | Available in this baseline |
| --- | --- |
| Platform and company administration | Client creation, activation/suspension, user invitations and role assignment, departments |
| Document governance | Library, original files, revisions, text comparison, approval/publishing, review dates, archive/restore |
| Reader workspace | Published library, downloads, browser previews for PDF/text/video, version acknowledgements and suggestions |
| Reporting | Acknowledgement report and audit history with CSV export |
| Deferred from the HR portal | Inline Word annotations and stamped publication copies, automated re-review and acknowledgement email reminders, configurable role permissions, and older document/client migration |
| Commercial rollout | Pricing, checkout, subscription enforcement, production deployment, and shared sign-in are pending launch decisions |

Roles are enforced in the API. Platform accounts manage client access and do not gain document permissions. MongoDB user IDs are stable. An identity record links the Clerk user ID to the MongoDB user, leaving room for shared sign-in later.

## Project checks

```sh
npm run check
npm test
npm run build
```

This repository contains code and an example configuration. Populate environment settings separately for staging and production. Configure Clerk password-reset and invitation email templates, verify upload limits on the hosting platform, and back up the MongoDB database including the GridFS files and chunks before launch.

Existing Firebase sessions and credentials do not carry over to Clerk. Set up the Clerk application before using the new build. A previously provisioned DVC database needs explicit mapping of its existing users to Clerk identities before switching authentication.
