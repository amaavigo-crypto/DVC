# DVC

Document Version Control is a standalone Next.js App Router application. It uses its own Firebase Authentication project and MongoDB database. MongoDB holds company and document records. GridFS stores the original bytes of each revision.

## Run locally

1. Use Node.js 22 or later and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Create a Firebase project for DVC, enable Email/Password, register a web app, and add the app hostname to Firebase Authorized domains. Set the service account or provide application default credentials to the server.
3. Set `MONGODB_URI` to a MongoDB replica set or Atlas cluster and choose a dedicated database. The app uses transactions for document publishing and client provisioning.
4. Create the first platform administrator in Firebase Authentication. Set `DVC_PLATFORM_ADMIN_EMAIL` and run `npm run bootstrap`. This sets up the indexes and links the Firebase account to a platform administrator in MongoDB. `npm run bootstrap` without that email sets up the indexes only.
5. Run `npm run dev`, then sign in at `/login`. Platform administrators can create active clients from the Clients screen. Each client administrator can invite users and add departments.

When `SMTP_URL` is configured, invitations are emailed. If delivery fails and Firebase generated a password setup link, the inviter sees a shareable link. If a recipient does not have an invitation link, they can use **Forgot password**. Share reset links only with their intended recipients.

## Switch an existing Clerk deployment to Firebase

Configure the Firebase variables in `.env.example` in the hosting environment before deploying this version. Keep `MONGODB_URI` and `MONGODB_DB` pointed at the existing DVC database. In a trusted operator checkout configured for the same Firebase project and database, run:

```sh
npm run bootstrap
npm run migrate:firebase -- --email admin@example.com
```

Leave `DVC_PLATFORM_ADMIN_EMAIL` unset when running bootstrap for an existing deployment. Bootstrap updates indexes. Use the migration command for each active existing user who needs Firebase access, including platform and company admins. If an existing Firebase account has the same email, verify that account's email before linking it. If Firebase has no account for that user, the command creates one with a generated password. The user can set their password with **Forgot password** on `/login`. The command sends no email.

The migration preserves DVC user IDs, roles, memberships, document history, and stored files. Existing Firebase identity links are reused and Clerk sessions need a new sign-in. When the deployment is ready, verify one platform-admin and one company-user login against the published app.

## Document workflow

- An author creates a document and adds minor or major revisions. GridFS retains each original file and the server records its SHA-256 hash. The file size limit defaults to 25 MiB. Configure the reverse proxy and hosting platform to permit that size, or lower `DVC_MAX_UPLOAD_BYTES` to match the deployment.
- A reviewer approves, rejects, or requests a revision. A publisher publishes an approved latest revision. Publishing atomically supersedes the previous publication. Publishers can withdraw or expire a publication, and company administrators can archive or restore documents.
- A document can be published for the whole company or one department. Readers can open the current approved publication for their audience and acknowledge that specific version. Company administrators can record offline acknowledgements and export a report.
- Authorized users can compare text in DOCX, TXT, and Markdown files up to 2 MiB. Approved file types also include PDF, legacy Word, and video uploads. File downloads always pass the workspace and version access checks.
- Users can send policy suggestions. Reviewers and publishers can accept or decline them. The audit screen shows and exports the 200 most recent company events. The database retains the history beyond that window.

## Library

Use **Library** to create folders and upload source files. Each company member has their own Library, including folders and files. Uploads use the same file-size limit as document versions and are stored in a separate MongoDB GridFS bucket.

Authors and company admins can open a supported file and choose **Create document** or **Use as a new revision**. The document and revision forms also offer **Select from Library**. DVC copies the selected bytes into the draft's own version file and verifies the copy against the source hash. Review, publication and acknowledgement continue through the existing document workflow.

## Dashboards, review comments, controlled copies and reminders

- **Overview** adapts to the role: readers see **My policies** (awaiting you, acknowledged, all), while authors, reviewers, publishers and admins see KPI cards, a decision queue, a compliance radar and upcoming review dates. The bell in the top bar lists work waiting for you.
- **Review & publish** has tabs for versions needing a decision, approved versions ready to publish, revisions with the author, review dates and a decision log.
- **Compliance tracker** shows acknowledgement progress by person or by policy, with department filters, CSV export, offline sign-off, and reminder emails (admins and publishers; one reminder per person per version every 24 hours).
- **Document detail** has Overview, Versions (history and text comparison), Comments (review comments that reviewers and authors resolve) and Activity tabs. PDF, Word (.docx), text and video files preview in the browser.
- **Controlled copies:** when a PDF version is published, DVC adds a company header and footer (document code, version, effective date, page numbers) as a separate copy. Readers and the default download get that copy; authors, reviewers and publishers can still download the original. Word files are not stamped yet.
- **Scheduled reminders:** call `GET /api/cron/reminders` once a day with `Authorization: Bearer $CRON_SECRET` (16 or more characters). It emails people who have not acknowledged a document three days after publication, warns document owners 14 days before a review date, and sends the re-review reminder: from two days before a published version's review date (or once it has passed), everyone who can revise the document receives one email per review date with its open employee suggestions attached. No draft is created automatically. All reminder paths need `SMTP_URL`. Run `npm run bootstrap` once to add the new indexes.

## Product boundaries

| Area | Available in this baseline |
| --- | --- |
| Platform and company administration | Client creation, activation/suspension, user invitations and role assignment, departments |
| Document governance | Source Library with folders and file reuse, original files, revisions, text comparison, approval/publishing, review dates, archive/restore |
| Reader workspace | Published library, downloads, browser previews for PDF/text/video, version acknowledgements and suggestions |
| Reporting | Acknowledgement report and audit history with CSV export |
| Deferred from the HR portal | In-browser document editor, inline (positioned) annotations, stamped Word copies, configurable role permissions, and older document/client migration |
| Commercial rollout | Pricing, checkout, subscription enforcement, production deployment, and shared sign-in are pending launch decisions |

Roles are enforced in the API. Platform accounts manage client access and do not gain document permissions. MongoDB user IDs are stable. An identity record links the Firebase project and UID to the MongoDB user, leaving room for shared sign-in later.

## Project checks

```sh
npm run check
npm test
npm run build
```

This repository contains code and an example configuration. Populate environment settings separately for staging and production. Configure Firebase password-reset and invitation email templates, verify upload limits on the hosting platform, and back up the MongoDB database including the GridFS files and chunks before launch.

## Ask DVC assistant

A chat button in the workspace answers questions about documents, versions, reviews, acknowledgements and the file Library. Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`, `OPENAI_BASE_URL`, `AI_MONTHLY_CALLS`) to switch it on; without a key the panel says it is not set up.

- The model never touches the database. It can only call fixed tools, each run as the signed-in person with the same visibility rules as the screens. Counts are worked out in code.
- Document text is searchable from the published version only. It is saved when a version is published (Word, PDF, text, Markdown and editor documents). Scanned PDFs without a text layer and videos cannot be searched. Run `npm run index:text` once to index versions that were published before this feature.
- Acknowledging, sending a draft for review and sending reminders are prepared as confirmation cards. Nothing changes until the person presses Confirm; a card works once and expires after 30 minutes.
- One question counts as one call against the company's monthly limit.
