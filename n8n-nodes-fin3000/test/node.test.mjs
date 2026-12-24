import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fin3000 } from '../dist/nodes/Fin3000/Fin3000.node.js';
import { Fin3000Api } from '../dist/credentials/Fin3000Api.credentials.js';

const node = new Fin3000();
const firm = '34000000-0000-4000-8000-000000000001',
	customer = '34000000-0000-4000-8000-000000000002',
	foreign = '34000000-0000-4000-8000-000000000003';
const batchId = '34000000-0000-4000-8000-000000000004',
	itemId = '34000000-0000-4000-8000-000000000005';
const connection = {
	kind: 'api_key',
	businessUnits: [{ id: firm, name: 'North' }],
	allBusinessUnits: true,
};
const receipt = {
	operation: 'uploadReceipt',
	reference: 'message-1',
	companyId: firm,
	binaryField: 'data',
};
const client = {
	operation: 'createCustomer',
	reference: 'crm-1',
	mode: 'apply',
	customer: { company: 'Sample GmbH' },
};
const invoice = {
	operation: 'createDraft',
	customerId: customer,
	companyId: firm,
	reference: 'order-1',
	mode: 'apply',
	lines: {
		item: [{ title: 'Service', quantity: '1', unitPrice: '100.00', expectedTaxRate: '19' }],
	},
};
const saved = { saved: true, id: customer },
	savedDraft = {
		...saved,
		id: itemId,
		documentId: itemId,
		customerId: customer,
		businessUnitId: firm,
		state: 'draft',
		itemCount: 1,
	};
const bank = {
	operation: 'listTransactions',
	companyId: firm,
	dateFrom: '2026-05-01',
	dateTo: '2026-05-31',
};
const empty = {
	businessUnitsIncluded: ['North'],
	countReturned: 0,
	results: [],
	nextCursor: null,
	truncated: false,
};
const file = Buffer.from('%PDF-1.6\nSynthetic\n%%EOF');
const ok = (body) => ({ statusCode: 200, body });
const failure = (statusCode, code) => ({
	statusCode,
	body: { errors: [{ code, detail: 'secret-string' }] },
});
const miss = failure(422, 'object_not_visible');
const root = 'https://api.fin3000.com/api/v1/integrations/';
function context(inputs, handler, settings = {}) {
	const http = async (_type, opts) => {
		assert.equal(_type, 'fin3000Api');
		assert(opts.url.startsWith(root));
		assert(opts.disableFollowRedirect);
		assert.equal(opts.maxRedirects, 0);
		assert(!opts.headers.Authorization && !opts.headers['X-Business-Unit']);
		if (opts.url === root + 'connection/') return settings.connection || ok(connection);
		return handler(opts.url.slice(root.length, -1), opts);
	};
	return {
		getInputData: () => inputs.map(() => ({ json: {} })),
		getNodeParameter: (name, i, fallback) => inputs[i][name] ?? fallback,
		getNode: () => ({
			name: 'Fin3000',
			type: '@fin3000/n8n-nodes-fin3000.fin3000',
			typeVersion: 1,
			parameters: {},
		}),
		continueOnFail: () => settings.keep === true,
		helpers: {
			httpRequestWithAuthentication: http,
			httpRequest: settings.storage || (() => assert.fail('Unexpected transfer')),
			assertBinaryData: () => ({
				fileName: 'example.pdf',
				mimeType: 'application/pdf',
				...settings.meta,
			}),
			getBinaryDataBuffer: async () => settings.bytes || file,
		},
	};
}
async function execute(items, handler, settings) {
	const [rows] = await node.execute.call(
		context(Array.isArray(items) ? items : [items], handler, settings),
	);
	return rows;
}
const one = async (input, handler, settings) => (await execute(input, handler, settings))[0].json;
test('six resources, twelve actions and a masked credential', () => {
	const list = node.description.properties;
	assert.equal(list.find((x) => x.name === 'resource').options.length, 6);
	assert.equal(list.filter((x) => x.name === 'operation').flatMap((x) => x.options).length, 12);
	const auth = new Fin3000Api();
	assert(auth.properties[0].typeOptions.password);
	assert(auth.test.request.disableFollowRedirect);
	assert(auth.test.request.baseURL.startsWith('https://api.fin3000.com/'));
});
test('examples are inactive, standalone and contain no credentials', () => {
	for (const key of ['receipt', 'open-items']) {
		const w = JSON.parse(readFileSync('examples/' + key + '.json'));
		assert.equal(w.active, false);
		assert.equal(w.settings.saveDataErrorExecution, 'none');
		assert(!w.nodes.some((n) => n.credentials));
		assert(!w.pinData);
		assert(w.nodes.some((n) => n.type.endsWith('.fin3000')));
		for (const entry of w.nodes.filter((n) => n.type.endsWith('.code')))
			new (Object.getPrototypeOf(async () => {}).constructor)(entry.parameters.jsCode);
	}
});
test('discovery and explicit permissions', async () => {
	const opts = await node.methods.loadOptions.getCompanies.call(context([]));
	assert.equal(opts[0].value, firm);
	for (const input of [
		client,
		bank,
		{ operation: 'listOpenItems', side: 'payable' },
		{ operation: 'prepareReview' },
	])
		await assert.rejects(
			execute(input, null, { connection: ok({ ...connection, allBusinessUnits: false }) }),
			/access to all companies/,
		);
	await assert.rejects(execute({ ...invoice, companyId: foreign }, null), /unavailable/);
	await assert.rejects(
		execute(bank, null, {
			connection: ok({
				...connection,
				businessUnits: [...connection.businessUnits, { id: foreign, name: 'North' }],
			}),
		}),
		/duplicate company/,
	);
});
test('write keys separate modes and bind retries', async () => {
	const calls = [];
	const fn = (path, { body, headers }) => {
		calls.push({ path, body, key: headers['Idempotency-Key'] });
		return ok(body.dryRun ? { previewText: 'Check' } : savedDraft);
	};
	for (const mode of ['preview', 'apply', 'apply']) await execute({ ...invoice, mode }, fn);
	assert.notEqual(calls[0].key, calls[1].key);
	assert.deepEqual(calls[1], calls[2]);
	assert.equal(calls[1].body.items[0].unitPrice, '100.00');
	assert.equal(calls[0].body.dryRun, true);
	assert.equal(calls[1].path, 'operations/create-invoice-draft');
	await assert.rejects(execute({ ...invoice, mode: 'upload' }, fn), /valid mode/);
	await assert.rejects(execute([invoice, invoice], fn), /Duplicate request/);
	assert.equal(calls.length, 3);
});
test('reject contradictory write confirmations', async () => {
	for (const patch of [
		{ saved: false },
		{ customerId: foreign },
		{ documentId: foreign },
		{ state: 'issued' },
		{ itemCount: 2 },
		{ itemCount: undefined },
		{ businessUnitId: undefined },
	]) {
		const row = await one(invoice, () => ok({ ...savedDraft, ...patch }), { keep: true });
		assert.equal(row.status, 'unknown');
	}
	await assert.rejects(
		execute({ ...client, mode: 'preview' }, () => ok(saved)),
		/not confirmed/,
	);
	const r = await one(
		client,
		() => {
			throw Error('secret-string');
		},
		{ keep: true },
	);
	assert.equal(r.status, 'unknown');
	assert(!JSON.stringify(r).includes('secret-string'));
});
test('patch explicitly selected fields only', async () => {
	const edit = {
		operation: 'updateCustomer',
		mode: 'apply',
		reference: 'crm-2',
		customerId: customer,
		customer: { paymentDueDays: 0, email: 'new@example.org', emailId: foreign },
	};
	let sent;
	await execute(edit, (_, opts) => {
		sent = opts.body;
		return ok(saved);
	});
	assert.deepEqual(sent.changes, {
		paymentDueDays: 0,
		email: { emailId: foreign, email: 'new@example.org' },
	});
	await assert.rejects(execute({ ...edit, customer: {} }, null), /at least one/);
	await assert.rejects(
		execute({ ...edit, customer: { email: 'test@example.com' } }, null),
		/emailId/,
	);
});
test('one page, safe cursor and account-wide payables', async () => {
	let sent;
	const next = await one({ ...bank, noDocument: true }, (_, opts) => {
		sent = opts.body;
		return ok({
			...empty,
			truncated: true,
			nextCursor: 'next',
			results: [{ id: customer }],
			countReturned: 1,
		});
	});
	assert.equal(next.status, 'partial');
	assert.equal(next.nextCursor, 'next');
	assert.equal(sent.hasDocument, false);
	assert.equal((await one(bank, () => ok(empty))).status, 'empty');
	for (const nextCursor of [' ', 'same', {}, null])
		await assert.rejects(
			execute({ ...bank, cursor: 'same' }, () => ok({ ...empty, truncated: true, nextCursor })),
			/Pagination/,
		);
	await assert.rejects(execute({ ...bank, dateTo: '2026-02-31' }, null), /YYYY/);
	await assert.rejects(
		execute(bank, () => ok({ ...empty, businessUnitsIncluded: ['South'] })),
		/company/,
	);
	await one({ operation: 'listOpenItems', side: 'payable', companyId: foreign }, (_, opts) => {
		sent = opts.body;
		return ok({ ...empty, side: 'payable' });
	});
	assert.equal(sent.businessUnitId, undefined);
});
test('continue on error preserves input references without leaking service data', async () => {
	const rows = await execute([bank, { ...bank, companyId: foreign }, bank], () => ok(empty), {
		keep: true,
	});
	assert.deepEqual(
		rows.map((r) => r.pairedItem.item),
		[0, 1, 2],
	);
	assert.equal(rows[1].json.status, 'error');
	assert.equal(rows[2].json.status, 'empty');
	for (const code of [301, 401, 403, 409, 422, 429, 500]) {
		const item = await one(bank, () => failure(code, 'secret-string'), { keep: true });
		assert.equal(item.status, 'error');
		assert(!JSON.stringify(item).includes('secret-string'));
	}
	const failed = await execute([bank, bank], null, {
		keep: true,
		connection: failure(403, 'private'),
	});
	assert.equal(failed[1].json.itemIndex, 1);
});
function scenario(options = {}) {
	let batch,
		transferCount = 0,
		probes = 0,
		stored = false,
		prepareCount = 0;
	const manifests = [];
	const handler = (path, { body }) => {
		if (path === 'workflows/prepare-bookkeeping-upload') {
			prepareCount++;
			manifests.push(body);
			const item = body.items[0];
			batch ??= {
				businessUnit: firm,
				id: batchId,
				clientBatchId: body.clientBatchId,
				items: [{ ...item, id: itemId, state: 'declared', expectedSize: item.size }],
			};
			const fields = {
				key: 'incoming/' + foreign + '/' + itemId + '/payload',
				'Content-Type': item.contentType,
				'x-amz-meta-intake-item': itemId,
				'x-amz-algorithm': 'AWS4-HMAC-SHA256',
				'x-amz-credential': 'dummy',
				'x-amz-date': '20261224',
				policy: 'dummy',
				'x-amz-signature': String(prepareCount),
				...options.fields,
			};
			return ok({
				batch,
				uploads: [
					{
						fields,
						url: 'https://fsn1.your-objectstorage.com/quarantine-api',
						itemId,
						clientItemId: item.clientItemId,
						minimumBytes: 1,
						maximumBytes: 100,
						expiresAt: '2099-12-24T11:00:00Z',
						...options.upload,
					},
				],
			});
		}
		if (path === 'workflows/complete-bookkeeping-upload') {
			probes++;
			if (options.probe) return options.probe;
			if (!stored) return miss;
			Object.assign(batch.items[0], { state: 'done', invoiceId: customer });
			if (options.badFinish)
				return ok({ batch: { ...batch, items: [{ ...batch.items[0], id: foreign }] } });
			return ok({ batch });
		}
		assert.equal(path, 'operations/get-bookkeeping-upload-status');
		return ok({ batch });
	};
	const storage = (opts) => {
		assert(opts.disableFollowRedirect);
		assert(!opts.headers.Authorization);
		assert(opts.body.includes(file));
		assert(opts.body.toString().includes('name="x-amz-signature"\r\n\r\n' + prepareCount));
		transferCount++;
		if (options.before && transferCount === 1) throw Error('lost');
		stored = true;
		if (options.after && transferCount === 1) throw Error('lost');
		return { statusCode: 204 };
	};
	return {
		run: (params) => one({ ...receipt, ...params }, handler, { storage, keep: true }),
		counts: () => [transferCount, probes],
		manifests,
	};
}
test('the receipt is published only with an invoice UUID', async () => {
	const input = { operation: 'getStatus', companyId: firm, batchId };
	const get = (invoiceId) =>
		one(
			input,
			() =>
				ok({
					batch: {
						id: batchId,
						businessUnit: firm,
						items: [{ id: itemId, state: 'done', invoiceId }],
					},
				}),
			{ keep: true },
		);
	for (const value of [true, 'invalid', 0, {}]) {
		const failed = await get(value);
		assert.equal(failed.status, 'unknown');
		assert.equal(failed.batchId, batchId);
	}
	assert.equal((await get(null)).status, 'check_publication');
	assert.equal((await get(customer)).status, 'done');
});
test('resume interrupted uploads before and after transfer', async () => {
	for (const stage of ['before', 'after']) {
		const session = scenario({ [stage]: true });
		const first = await session.run();
		assert.equal(first.status, 'unknown');
		assert.equal(first.batchId, batchId);
		assert.equal((await session.run()).status, 'done');
		assert.equal((await session.run()).invoiceId, customer);
		assert.deepEqual(session.manifests[0], session.manifests[2]);
		assert.deepEqual(session.counts(), stage === 'after' ? [1, 2] : [2, 3]);
	}
});
test('reject malformed, expired or untrusted storage instructions and ambiguous probes', async () => {
	for (const opts of [
		{ upload: { url: 'https://example.org/' } },
		{ upload: { expiresAt: '2000-01-01' } },
		{ fields: { key: 'wrong/' + itemId + '/payload' } },
		{ fields: { bogus: 'x' } },
		{ probe: failure(403, 'object_not_visible') },
		{ probe: failure(422, 'other') },
		{ probe: ok({ missing: true }) },
	]) {
		const s = scenario(opts);
		assert.notEqual((await s.run()).status, 'done');
		assert.equal(s.counts()[0], 0);
	}
	const resume = scenario();
	assert.equal((await resume.run({ resumeOnly: true })).status, 'error');
	assert.equal(resume.counts()[0], 0);
	const unclear = await scenario({ badFinish: true }).run();
	assert.equal(unclear.status, 'unknown');
	assert.equal(unclear.batchId, batchId);
	await assert.rejects(execute(receipt, null, { bytes: Buffer.from('bad') }), /contents/);
	await assert.rejects(execute(receipt, null, { meta: { bytes: 10485761 } }), /10 MiB/);
});
test('booking review is read-only and requires a real account selection', async () => {
	const input = { operation: 'prepareReview', transactionId: customer, accountNumber: 4930 };
	const review = {
		prepared: true,
		reviewKind: 'transaction_booking',
		proposalId: itemId,
		draftId: itemId,
		expiresAt: new Date(Date.now() + 1800000).toISOString(),
		expiresReason: 'draft_ttl',
		reviewUrl: 'https://app.fin3000.com/accounting/booking-review/' + itemId,
	};
	let request;
	await one(input, (path, { body }) => {
		request = { path, body };
		return ok(review);
	});
	assert.deepEqual(request, {
		path: 'workflows/prepare-booking-review',
		body: { items: [{ operation: 'book', transactionId: customer, accountNumber: 4930 }] },
	});
	await assert.rejects(execute({ ...input, accountNumber: 0 }, null), /account/);
	await assert.rejects(
		execute(input, () => ok({})),
		/proposal ID/,
	);
	for (const patch of [
		{ prepared: false },
		{ reviewKind: 'booking_create' },
		{ draftId: foreign },
		{ transactionId: foreign },
		{ reviewUrl: 'https://app.fin3000.com.example.org/accounting/booking-review/' + itemId },
		{ expiresAt: 'invalid' },
		{ expiresReason: undefined },
	]) {
		await assert.rejects(
			execute(input, () => ok({ ...review, ...patch })),
			/Unexpected booking proposal/,
		);
	}
});
test('booking context belongs to the requested transaction and grants no approval', async () => {
	const input = { operation: 'getContext', transactionId: customer };
	const result = { contextIsFinancialApproval: false, transactions: [{ transactionId: customer }] };
	assert.deepEqual(await one(input, () => ok(result)), result);
	for (const response of [
		{},
		{ ...result, contextIsFinancialApproval: true },
		{ ...result, transactions: [] },
		{ ...result, transactions: [{ transactionId: foreign }] },
	]) {
		await assert.rejects(
			execute(input, () => ok(response)),
			/Unexpected booking context/,
		);
	}
});
