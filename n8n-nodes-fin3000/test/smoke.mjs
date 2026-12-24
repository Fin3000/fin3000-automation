// Disposable n8n integration fixture. Run with the isolated Docker recipe in README.md.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { createServer } from 'node:https';
import { createServer as socketServer, connect } from 'node:net';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';

assert(
	Object.values(networkInterfaces())
		.flat()
		.every((i) => i.internal),
	'Use a disposable network-free container',
);
assert.equal(process.env.N8N_LOCAL_FIXTURE, '1');
const name = '@fin3000/n8n-nodes-fin3000';
const root = '/home/node/.n8n/nodes';
const folder = root + '/node_modules/' + name;
mkdirSync(folder, { recursive: true });
execFileSync('tar', ['-xzf', '/qa/fin3000.tgz', '-C', folder, '--strip-components=1']);
symlinkSync(
	'/usr/local/lib/node_modules/n8n/node_modules/n8n-workflow',
	root + '/node_modules/n8n-workflow',
	'dir',
);
writeFileSync(
	root + '/package.json',
	JSON.stringify({ name: 'local-test', dependencies: { [name]: '0.1.0' } }),
);
const firm = '34000000-0000-4000-8000-000000000001',
	customer = '34000000-0000-4000-8000-000000000002';
const transaction = '34000000-0000-4000-8000-000000000003',
	invoice = '34000000-0000-4000-8000-000000000004';
const draft = '34000000-0000-4000-8000-000000000005';
const batchId = '34000000-0000-4000-8000-000000000006',
	itemId = '34000000-0000-4000-8000-000000000007';
const incoming = '34000000-0000-4000-8000-000000000009',
	proposal = '34000000-0000-4000-8000-000000000010';
const exampleMode = process.argv.includes('--examples');
const company = 'Workshop North',
	original = exampleMode
		? '<example>Training file only</example>'
		: '%PDF-1.6\nSynthetic ER-781\n%%EOF',
	supplier = 'Nordwerk GmbH';
let batch,
	fields,
	stored = false,
	transfers = 0,
	problem;
const captured = new Map();
const seen = new Map(),
	paths = new Set();
const mock = createServer(
	{ key: readFileSync('/qa/qa.key'), cert: readFileSync('/qa/qa.pem') },
	async (req, res) => {
		try {
			const data = [];
			for await (const chunk of req) data.push(chunk);
			const raw = Buffer.concat(data).toString();
			if (req.headers.host === 'fsn1.your-objectstorage.com') {
				assert.equal(req.url, '/quarantine-api');
				assert(!req.headers.authorization && !req.headers['idempotency-key'] && !stored);
				const names = Array.from(raw.matchAll(/ name="([^"]+)"/g), (m) => m[1]);
				assert.deepEqual(names, [...Object.keys(fields), 'file']);
				for (const [k, v] of Object.entries(fields))
					assert(raw.includes('name="' + k + '"\r\n\r\n' + v + '\r\n'));
				assert(raw.includes('\r\n\r\n' + original + '\r\n'));
				stored = true;
				transfers++;
				res.writeHead(204);
				res.end();
				return;
			}
			assert.equal(req.headers.host, 'api.fin3000.com');
			assert.equal(req.headers.authorization, 'Bearer local-dummy-only');
			assert(!req.headers['x-business-unit']);
			const path = req.url.replace(/^\/api\/v1\/integrations\//, '').replace(/\/$/, '');
			paths.add(path);
			const body = raw ? JSON.parse(raw) : {};
			captured.set(path, {
				path: req.url.replace(invoice, '{id}'),
				method: req.method.toLowerCase(),
				body,
				hasKey: !!req.headers['idempotency-key'],
			});
			const send = (v, code = 200) => {
				res.writeHead(code, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify(v));
			};
			if (path === 'connection')
				return send({
					kind: 'api_key',
					allBusinessUnits: true,
					businessUnits: [{ id: firm, name: company }],
				});
			if (body.businessUnitId) assert.equal(body.businessUnitId, firm);
			if (/^operations\/(create|update)-|^workflows\/(prepare|complete)-bookkeeping/.test(path)) {
				const k = req.headers['idempotency-key'];
				assert.match(k, /^[\da-f-]{36}$/);
				if (seen.has(k)) assert.deepEqual(seen.get(k), { body, path });
				seen.set(k, { body, path });
			}
			const page = (entry) => ({
				businessUnitsIncluded: [company],
				results: [entry],
				countTotal: 1,
				countReturned: 1,
				truncated: false,
				nextCursor: null,
			});
			const amount = { amount: '119.00', currency: 'EUR' };
			switch (path) {
				case 'operations/search-clients':
					return send(page({ id: customer, displayName: supplier, isCustomer: true }));
				case 'operations/get-client':
					assert.equal(body.clientId, customer);
					return send({ id: customer, company: supplier });
				case 'operations/create-client':
					assert.equal(body.company, supplier);
					return send({ saved: !body.dryRun, id: customer, name: supplier });
				case 'operations/update-client':
					assert.equal(body.clientId, customer);
					assert.deepEqual(body.changes, { paymentDueDays: 14 });
					return send({ saved: !body.dryRun, id: customer, name: supplier });
				case 'operations/create-invoice-draft':
					assert.equal(body.businessUnitId, firm);
					assert.equal(body.customerId, customer);
					assert.equal(body.items[0].unitPrice, '100.00');
					return send({
						id: draft,
						documentId: draft,
						businessUnitId: firm,
						saved: !body.dryRun,
						state: 'draft',
						itemCount: body.items.length,
						customerId: customer,
						executed: !body.dryRun,
						totals: { gross: amount },
					});
				case 'invoices/' + invoice:
					return send({ id: invoice, number: 'RE-45001', totalGross: amount, status: 'open' });
				case 'operations/list-open-items':
					assert.equal(body.businessUnitId, firm);
					assert.equal(body.side, 'receivable');
					return send({ ...page({ id: invoice, openAmount: amount }), side: body.side });
				case 'operations/search-transactions':
					assert.equal(body.businessUnitId, firm);
					return send(
						page({ id: transaction, amount: { ...amount, amount: '-119.00' }, hasDocument: true }),
					);
				case 'workflows/get-booking-context':
					assert.deepEqual(body.transactionIds, [transaction]);
					return send({
						contextIsFinancialApproval: false,
						transactions: [{ transactionId: transaction }],
					});
				case 'workflows/prepare-booking-review':
					assert.deepEqual(body.items, [
						{ operation: 'book', transactionId: transaction, accountNumber: 4930 },
					]);
					return send({
						prepared: true,
						reviewKind: 'transaction_booking',
						proposalId: proposal,
						draftId: proposal,
						reviewUrl: 'https://app.fin3000.com/accounting/booking-review/' + proposal,
						expiresAt: new Date(Date.now() + 1800000).toISOString(),
						expiresReason: 'draft_ttl',
					});
				case 'workflows/prepare-bookkeeping-upload': {
					const file = body.items[0];
					assert.equal(body.businessUnitId, firm);
					assert.equal(file.name, exampleMode ? 'training.xml' : 'receipt.pdf');
					assert.equal(file.size, Buffer.byteLength(original));
					batch ??= {
						id: batchId,
						businessUnit: firm,
						clientBatchId: body.clientBatchId,
						items: [{ ...file, id: itemId, state: 'declared', expectedSize: file.size }],
					};
					fields = {
						key: 'incoming/34000000-0000-4000-8000-000000000008/' + itemId + '/payload',
						'Content-Type': file.contentType,
						'x-amz-meta-intake-item': itemId,
						'x-amz-algorithm': 'AWS4-HMAC-SHA256',
						'x-amz-credential': 'dummy',
						'x-amz-date': '20261224',
						policy: 'dummy',
						'x-amz-signature': randomUUID(),
					};
					return send({
						batch,
						uploads: stored
							? []
							: [
									{
										itemId,
										clientItemId: file.clientItemId,
										url: 'https://fsn1.your-objectstorage.com/quarantine-api',
										minimumBytes: file.size,
										maximumBytes: file.size,
										expiresAt: new Date(Date.now() + 300000).toISOString(),
										fields,
									},
								],
					});
				}
				case 'workflows/complete-bookkeeping-upload':
					assert.equal(body.batchId, batchId);
					assert.equal(body.items[0].itemId, itemId);
					if (!stored) return send({ errors: [{ code: 'object_not_visible' }] }, 422);
					Object.assign(batch.items[0], { state: 'done', invoiceId: incoming });
					return send({ batch });
				case 'operations/get-bookkeeping-upload-status':
					assert.equal(body.batchId, batchId);
					return send({ batch });
				default:
					throw Error('Unexpected request ' + path);
			}
		} catch (e) {
			problem = e;
			console.error(e.message);
			res.writeHead(400);
			res.end('{}');
		}
	},
);
await new Promise((r) => mock.listen(443, '127.0.0.1', r));
const credential = {
	type: 'fin3000Api',
	name: 'QA Fin3000',
	id: 'Fin3000NativeKey',
	data: { apiKey: 'local-dummy-only' },
};
const nodes = [],
	connections = {};
function add(label, type, parameters = {}, version = 1) {
	const n = {
		id: randomUUID(),
		name: label,
		type,
		typeVersion: version,
		position: [nodes.length * 230, 0],
		parameters,
	};
	if (type === name + '.fin3000')
		n.credentials = { fin3000Api: { id: credential.id, name: credential.name } };
	if (nodes.length)
		connections[nodes.at(-1).name] = { main: [[{ node: label, type: 'main', index: 0 }]] };
	nodes.push(n);
}
function action(label, resource, operation, fields = {}) {
	add(label, name + '.fin3000', { resource, operation, ...fields });
}
add('Start isolated demo', 'n8n-nodes-base.manualTrigger');
action('Create test customer', 'customer', 'createCustomer', {
	reference: 'customer-1',
	mode: 'apply',
	customer: { company: supplier },
});
action('Find customer', 'customer', 'searchCustomers', { companyId: firm, query: 'Nordwerk' });
action('Read customer', 'customer', 'getCustomer', { customerId: '={{ $json.results[0].id }}' });
action('Preview changed payment terms', 'customer', 'updateCustomer', {
	reference: 'terms-1',
	mode: 'preview',
	customerId: '={{ $json.id }}',
	customer: { paymentDueDays: 14 },
});
action('Draft invoice for EUR 119', 'invoice', 'createDraft', {
	reference: 'order-1',
	mode: 'apply',
	companyId: firm,
	customerId: customer,
	lines: {
		item: [{ title: 'Stationery', unitPrice: '100.00', quantity: '1', expectedTaxRate: '19' }],
	},
});
action('Read existing issued invoice', 'invoice', 'getInvoice', { invoiceId: invoice });
action('Check outstanding EUR 119', 'openItem', 'listOpenItems', {
	companyId: firm,
	side: 'receivable',
	pageSize: 50,
});
add(
	'Make synthetic receipt',
	'n8n-nodes-base.code',
	{
		jsCode:
			'return [{json:{},binary:{data:await this.helpers.prepareBinaryData(Buffer.from(' +
			JSON.stringify(original) +
			"),'receipt.pdf','application/pdf')}}];",
	},
	2,
);
action('Upload synthetic original', 'receipt', 'uploadReceipt', {
	reference: 'receipt-1',
	companyId: firm,
	binaryField: 'data',
});
action('Check receipt status', 'receipt', 'getStatus', {
	companyId: firm,
	batchId: '={{ $json.batchId }}',
});
action('Find May bank transaction', 'transaction', 'listTransactions', {
	companyId: firm,
	dateFrom: '2026-05-01',
	dateTo: '2026-05-31',
	pageSize: 50,
});
action('Read booking context', 'booking', 'getContext', {
	transactionId: '={{ $json.results[0].id }}',
});
action('Prepare review only', 'booking', 'prepareReview', {
	transactionId: '={{ $json.transactions[0].transactionId }}',
	accountNumber: 4930,
});
const workflow = {
	id: 'Fin3000NativeQA1',
	name: 'QA - Fin3000 accounting with synthetic data',
	active: false,
	nodes,
	connections,
	settings: {
		executionOrder: 'v1',
		saveManualExecutions: false,
		saveDataSuccessExecution: 'none',
		saveDataErrorExecution: 'none',
	},
};
writeFileSync('/tmp/credential.json', JSON.stringify([credential]));
const examples = ['open-items', 'receipt'].map((key, i) => {
	const data = JSON.parse(readFileSync(folder + '/examples/' + key + '.json', 'utf8'));
	assert.equal(data.active, false);
	data.id = 'Fin3000Example0' + i;
	for (const n of data.nodes) {
		if (n.type !== name + '.fin3000') continue;
		assert(!n.credentials && n.parameters.companyId === '');
		n.credentials = { fin3000Api: { id: credential.id, name: credential.name } };
		n.parameters.companyId = firm;
	}
	return data;
});
writeFileSync('/tmp/cases.json', JSON.stringify(exampleMode ? examples : [workflow]));
const run = async (...args) => {
	try {
		return (await promisify(execFile)('n8n', args, { timeout: 100000, maxBuffer: 16000000 }))
			.stdout;
	} catch (e) {
		console.error(e.stdout?.slice(-1700));
		throw Error('Failed: ' + args[0]);
	}
};
await run('import:credentials', '--input=/tmp/credential.json');
await run('import:workflow', '--input=/tmp/cases.json');
if (exampleMode) {
	for (const [i, example] of examples.entries()) {
		const output = await run('execute', '--id=' + example.id, '--rawOutput');
		if (problem) throw problem;
		assert(output.includes(i === 0 ? invoice : incoming));
		assert.equal(transfers, i);
		console.log('PASS isolated example', example.name);
	}
} else
	for (let i = 0; i < 2; i++) {
		const output = await run('execute', '--id=' + workflow.id, '--rawOutput');
		if (problem) throw problem;
		assert.match(output, /"prepared":\s*true/);
		assert.equal(transfers, 1);
		assert.equal(paths.size, 14);
		console.log('PASS isolated n8n run', i + 1, paths.size, 'routes,', transfers, 'transfer');
	}
if (process.argv.includes('--capture'))
	writeFileSync('/qa/requests.json', JSON.stringify([...captured.values()]));
if (process.argv.includes('--editor')) {
	socketServer((a) => {
		const b = connect(5678, '127.0.0.1');
		a.on('error', () => b.destroy());
		b.on('error', () => a.destroy());
		a.pipe(b).pipe(a);
	}).listen('/qa/editor.sock');
	const app = spawn('n8n', ['start'], { stdio: 'inherit' });
	app.on('exit', () => process.exit());
} else mock.close();
