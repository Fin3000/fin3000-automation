# Fin3000 for n8n

Create invoice drafts, collect receipts, and check open items in [Fin3000](https://fin3000.com/), the AI-first accounting platform from Germany. This community node uses the [Fin3000 REST API](https://fin3000.com/dev/rest-api/). It never issues or emails invoices, posts journal entries or initiates payments.

## Installation

This is a local release candidate. Availability in the n8n Cloud catalog depends on review by n8n. The package name is `@fin3000/n8n-nodes-fin3000`. After publication, self-hosted administrators can install this package in **Settings → Community nodes** if permitted by their instance policy.

For a local archive on a disposable self-hosted instance, stop n8n, run the following as the n8n service user and restart n8n. Adjust the home directory and absolute path to the archive. Keep a backup of your existing configuration.

```sh
mkdir -p "$HOME/.n8n/nodes"
cd "$HOME/.n8n/nodes"
npm install --ignore-scripts --legacy-peer-deps /absolute/path/fin3000-n8n-nodes-fin3000-0.1.0.tgz
```

Search for **Fin3000** in the node picker. Version 0.1.0 was tested with n8n 2.50.19 and n8n-workflow 2.50.15 in an isolated container using simulated HTTPS services. The tests cover the released format of the local archive. Live Fin3000 accounts, real object storage, virus scanning, document recognition and cloud installation remain unverified.

## Credentials

1. In Fin3000, create a dedicated API key under [Webhooks & API](https://fin3000.com/hilfe/api-und-webhooks-einrichten/). Start with the narrowest permissions for your task. Use different keys for reading and writing when possible.
2. In n8n, add **Fin3000 API**. Paste only the key into **API Key**. Saving tests the connection and lets you choose a company. Never paste the key into a workflow field.
3. Start with **Customer → Search** and a company your key can access. Select **Company Name or ID** from the list or use an expression with the exact company UUID. Review the result before enabling a schedule.

The installed node calls the live API. Use a disposable test company and review any automation rules it has enabled. There is no sandbox switch. Access to the connection does not guarantee access to each action.

## Resources and permissions

| Resource | Actions | Required access and behavior |
|---|---|---|
| Customer | Search, Get, Create, Update | Search uses customer, organization and account reads for one company. Get uses the record ID. Get, Create and Update require access across all companies. Create and Update need customer writes. Changing names may also need sales document reads. |
| Invoice | Create Draft, Get | Create Draft requires sales document writes plus customer, account and organization reads. Use an existing customer with a billing address, a company and 1–50 line items. Get reads an already issued invoice by ID. |
| Receipt | Upload, Get Status | Grant file and organization reads plus both bookkeeping upload actions on one company. Use the same key and assigned user throughout. |
| Bank Transaction | Search | Allow bank transaction and organization reads across all companies. Select a single company and a date range. Optionally select Missing Receipt Only. |
| Open Item | Get Many | Allow Payments reads and their dependencies across all companies. Receivables are filtered by one company. Payables cover the account. |
| Booking | Get Context, Prepare Review | Allow bookkeeping context reads and their dependencies across all companies. Use a transaction ID and for the review a DATEV account number. Fin3000 caches the proposal for 30 minutes. This review uses the existing invoice link. Resolve missing evidence and questions in Fin3000. |

A company filter narrows the request. The key can still have broader permissions. The connection must include every company for the actions marked above. The bank and receivables lists echo company names. Resolve ambiguous company names before using these actions.

## Examples

Import one of the bundled JSON files via **Import from File**. Both are inactive and contain no credentials.

- [Check overdue receivables](examples/open-items.json) reads the first page. Set the credential and company. Each input returns one object with `results`. An empty page has status `empty`. When status is `partial`, pass `nextCursor` as **Cursor** with the same filters. Page size is 1–50. Do not treat the first page as the full balance.
- [Upload and check a receipt](examples/receipt.json) creates a synthetic XML file. Set both Fin3000 steps to the same test credential and company. Executing it reserves an upload and transfers data. The example XML is not an invoice and may be rejected. Replace the first processing step with a trusted source that provides a binary file in `data` and a stable identifier in `sourceId`.

**Invoice example.** Choose **Create Draft**, select **Preview**, enter a customer UUID and add a line with quantity `1`, net unit price `100.00` and expected VAT rate `19`. For an ordinary 19% sale the gross amount should be EUR 119.00. Fin3000 determines the tax treatment. Check the preview and switch to **Apply** only to save the draft. The **Get** action is for issued invoices. Dates use YYYY-MM-DD. Decimal strings use a dot.

**Customer example.** Create a customer with a company or last name. If providing a billing address, supply all four fields. In Update, add just the fields to change. To edit an existing email address or phone number, use its ID from Get. Empty values are rejected to prevent accidental clearing. If your connection also covers suppliers, double-check the selected customer ID before saving.

## Retries and data handling

For each write, set **Request Reference** to a unique, stable source ID such as `{{ $json.orderId }}`. Use a different reference for each distinct request. The node derives different request IDs for preview and apply. The same reference and action identify an identical retry. Never reuse an ID to correct the contents of a saved order. One run checks for duplicate references before writing. Serialize work on the same source across workflows. Earlier items can succeed before a later one fails.

Receipt uploads accept PDF, XML, PNG or JPEG files up to 10 MiB. The reference, company, name and bytes determine the upload identifiers. Changing any of these can create another upload. A pending reservation can already have an object. The node asks Fin3000 to complete it first and transfers only if the specific missing-object response is returned. The signed transfer sends no API credential. Network delays can hide a previous transfer. After an uncertain response check **Get Status** with the batch ID. For an interrupted upload run **Upload** again with **Resume Only** enabled and the same original. This may reserve a batch but does not transfer new bytes. Disable it for new uploads. Review duplicates, rejected files, pending scans and invoices in Fin3000. Never reopen or retry a file marked infected.

- For 401 or 403, check the key, action permissions and granted companies. For 409, compare the original request. For 422, check the input and current record. For 429, wait for the service rate limit to reset.
- If the result is unknown, check Fin3000 before retrying. Keep the same reference for an unchanged request. With **Continue On Fail**, inspect `error` and `status` on each output item. Each result references its corresponding input.
- Limit access to workflow data, binary storage, execution history, logs and AI tools. Avoid pinning company data. Keep signing fields and API keys private. Before sharing diagnostics, remove business data and include only the node version, n8n version, action, input index and error code.

To upgrade, back up workflows and credentials and test a saved copy with the new version before switching production. To roll back, reinstall a previously tested archive and restore the compatible workflow. This is the first package version. To remove it, disable dependent workflows, uninstall the package and revoke unused keys. Removing the node does not undo changes made in Fin3000.

## Local development

Use Node.js 24 and npm. From this package directory run the following commands.

```sh
npm ci --ignore-scripts
npm run build
npm run lint
npm test
npm exec --ignore-scripts --yes --package=@n8n/scan-community-package@1.9.0 -- scan-community-package .
npm pack --ignore-scripts
```

For the integration test use a disposable Docker container with no external network. The following Linux example assumes the local user and the container user both have UID 1000. The test archive and the local certificate are only used in this container.

```sh
qa_dir=$(mktemp -d)
cp test/smoke.mjs "$qa_dir/"
cp fin3000-n8n-nodes-fin3000-0.1.0.tgz "$qa_dir/fin3000.tgz"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout "$qa_dir/qa.key" -out "$qa_dir/qa.pem" \
  -subj '/CN=fin3000-qa' -addext 'subjectAltName=DNS:api.fin3000.com,DNS:fsn1.your-objectstorage.com'
docker run --rm --network=none --add-host api.fin3000.com:127.0.0.1 \
  --add-host fsn1.your-objectstorage.com:127.0.0.1 -v "$qa_dir:/qa:ro" \
  -e N8N_LOCAL_FIXTURE=1 -e NODE_EXTRA_CA_CERTS=/qa/qa.pem \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false \
  --entrypoint node n8nio/n8n:2.50.19 /qa/smoke.mjs
```

The test installs the compiled archive, imports disposable credentials and runs a workflow twice. It checks all twelve operations and counts storage transfers. Append `--examples` after `/qa/smoke.mjs` to test both bundled examples in a separate disposable container with test credentials. Delete the temporary test directory after the run. The local package scanner skips npm provenance checks until publication.

## Release

The maintainer must control the Fin3000 GitHub organization and npm scope. Configure npm trusted publishing for `Fin3000/fin3000-automation`, workflow `publish.yml`, environment `npm`, and protect the release environment. The first publication may require setup by an authorized npm administrator. Only an approved tag `n8n-v<version>` on a commit from main should be selected for the manual workflow. Validate the public package and provenance before submitting to the [n8n Creator Portal](https://creators.n8n.io/nodes). The portal determines verification and official integration status.

[Support](https://fin3000.com/kontakt/) · [License](LICENSE)
