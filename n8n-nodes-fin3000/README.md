# Fin3000.com for n8n – invoice drafts, receipts and German bookkeeping

Turn an order into an invoice draft, collect receipts from an inbox and find overdue invoices in n8n. [Fin3000.com](https://fin3000.com/) is an AI-first accounting platform from Germany for freelancers and businesses of all sizes.

The **Fin3000** community node connects n8n to the [Fin3000 REST API](https://fin3000.com/dev/rest-api/). Its 12 actions cover customers, invoices, receipts, bank transactions, open items and accounting reviews. You decide when to issue an invoice or post an entry in Fin3000.

## What can I automate with n8n and Fin3000?

### Create an invoice draft from an order

Use **Customer → Search** to find the buyer. Check the match and billing address, then pass the customer ID and order lines to **Invoice → Create Draft**. Start in **Preview**. For one item at €100 net with 19% VAT, check that the gross total is €119. Switch to **Apply** to save an editable draft. You can [finish and issue the invoice in Fin3000](https://fin3000.com/rechnungen/).

### Collect receipts from Gmail, Outlook or Google Drive

Use the source node in n8n to download one file per input item. Pass the binary file to **Receipt → Upload** and use a stable attachment or file ID as the request reference. Send the returned `batchId` to **Receipt → Get Status**. Check the result in [Fin3000 receipt capture](https://fin3000.com/belegerfassung/) before retrying an upload.

[Download the receipt upload and status workflow](https://raw.githubusercontent.com/Fin3000/fin3000-automation/main/n8n-nodes-fin3000/examples/receipt.json) · Uses a synthetic XML file for setup.

### Track overdue invoices and supplier bills

Run **Open Item → Get Many** on a schedule. Select **Receivables (One Company)** and turn on **Overdue Only** for a list of unpaid customer invoices past their due date. Use **Payables (Whole Account)** for outstanding supplier bills. Follow each page before calculating a total. The node never sends reminders or initiates payments.

[Download the overdue invoices workflow](https://raw.githubusercontent.com/Fin3000/fin3000-automation/main/n8n-nodes-fin3000/examples/open-items.json) · Reads the first page on demand.

### Find missing receipts and prepare a DATEV account proposal

Search [bank transactions](https://fin3000.com/banking/) by company and date range. Turn on **Missing Receipt Only** to see which transactions have no linked document. Check the evidence in Fin3000. When a transaction is ready, use **Booking → Get Context** and **Booking → Prepare Review** with the selected DATEV account number. Open the returned review link in [Fin3000 accounting](https://fin3000.com/buchhaltung/). The proposal expires after 30 minutes. Creating it leaves the ledger unchanged.

## Installation

For self-hosted n8n, open **Settings → Community nodes → Install** and enter `@fin3000/n8n-nodes-fin3000`. Check that the selected version is **0.1.0 or later** before installing. If npm only lists `0.0.0-stage`, the first release is still pending. Installation depends on your instance policy. Availability in n8n Cloud requires verification by n8n.

For a local archive on a disposable self-hosted instance, stop n8n, run the following as the n8n service user and restart n8n. Adjust the home directory and absolute path to the archive. Keep a backup of your existing configuration.

```sh
mkdir -p "$HOME/.n8n/nodes"
cd "$HOME/.n8n/nodes"
npm install --ignore-scripts --legacy-peer-deps /absolute/path/fin3000-n8n-nodes-fin3000-0.1.0.tgz
```

Search for **Fin3000** in the node picker. Version 0.1.0 was tested with n8n 2.50.19 and n8n-workflow 2.50.15 in an isolated container using simulated HTTPS services. The tests run against the packaged node. Live Fin3000 accounts, real object storage, virus scanning, document recognition and cloud installation remain unverified.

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

## Configure the example workflows

Download a workflow above and choose **Import from File** in n8n. Both examples are inactive and contain no credentials.

- **Check overdue receivables** reads the first page. Set the credential and company. Each input returns one object with `results`. An empty page has status `empty`. When status is `partial`, pass `nextCursor` as **Cursor** with the same filters. Page size is 1–50. Do not treat the first page as the full balance.
- **Upload and check a receipt** creates a synthetic XML file. Set both Fin3000 steps to the same test credential and company. Executing it reserves an upload and transfers data. The example XML is not an invoice and may be rejected. Replace the first processing step with a trusted source that provides a binary file in `data` and a stable identifier in `sourceId`.

**Invoice fields.** Use a period as the decimal separator. For the order above, set **Quantity** to `1`, **Net Unit Price** to `100.00` and **Expected VAT Rate (%)** to `19`. Fin3000 determines the tax treatment. Enter dates as YYYY-MM-DD. **Invoice → Get** reads issued invoices.

**Customer example.** Create a customer with a company or last name. If providing a billing address, supply all four fields. In Update, add just the fields to change. To edit an existing email address or phone number, use its ID from Get. Empty values are rejected to prevent accidental clearing. If your connection also covers suppliers, double-check the selected customer ID before saving.

## Retries and data handling

For each write, set **Request Reference** to a unique, stable source ID such as `{{ $json.orderId }}`. Use a different reference for each distinct request. The node derives different request IDs for preview and apply. The same reference and action identify an identical retry. Never reuse an ID to correct the contents of a saved order. One run checks for duplicate references before writing. Serialize work on the same source across workflows. Earlier items can succeed before a later one fails.

Receipt uploads accept PDF, XML, PNG or JPEG files up to 10 MiB. The reference, company, name and bytes determine the upload identifiers. Changing any of these can create another upload. A pending reservation can already have an object. The node asks Fin3000 to complete it first and transfers only if the specific missing-object response is returned. The signed transfer sends no API credential. Network delays can hide a previous transfer. After an uncertain response check **Get Status** with the batch ID. For an interrupted upload run **Upload** again with **Resume Only** enabled and the same original. This may reserve a batch but does not transfer new bytes. Disable it for new uploads. Review duplicates, rejected files, pending scans and invoices in Fin3000. Never reopen or retry a file marked infected.

- For 401 or 403, check the key, action permissions and granted companies. For 409, compare the original request. For 422, check the input and current record. For 429, wait for the service rate limit to reset.
- If the result is unknown, check Fin3000 before retrying. Keep the same reference for an unchanged request. With **Continue On Fail**, inspect `error` and `status` on each output item. Each result references its corresponding input.
- Limit access to workflow data, binary storage, execution history, logs and AI tools. Avoid pinning company data. Keep signing fields and API keys private. Before sharing diagnostics, remove business data and include only the node version, n8n version, action, input index and error code.

To upgrade, back up workflows and credentials and test a saved copy with the new version before switching production. To roll back, reinstall a previously tested archive and restore the compatible workflow. This is the first package version. To remove it, disable dependent workflows, uninstall the package and revoke unused keys. Removing the node does not undo changes made in Fin3000.

## Can an AI agent use Fin3000 in n8n?

Yes. Connect a Fin3000 action as a tool in an n8n AI Agent workflow. Start with a read-only key and a task such as finding overdue invoices. Keep the company, credentials and write mode under your control. Review proposed changes before allowing a workflow to save them.

For a direct connection from a compatible AI assistant, see [Fin3000 for AI assistants and MCP](https://fin3000.com/ki-assistent/). This n8n node uses a separate REST API key.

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

[Support](https://fin3000.com/kontakt/) · [MIT license](https://github.com/Fin3000/fin3000-automation/blob/main/n8n-nodes-fin3000/LICENSE)
