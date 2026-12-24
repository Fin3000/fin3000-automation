import { NodeOperationError } from 'n8n-workflow';
import { createHash } from 'node:crypto';
import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { byCompany, needsAll, writes } from './properties';

type Context = IExecuteFunctions | ILoadOptionsFunctions;
export class Problem extends Error {
	constructor(
		message: string,
		readonly status = 'error',
		readonly batchId?: string,
	) {
		super(message);
	}
}
export function check(value: unknown, message: string): asserts value {
	if (!value) throw new Problem(message);
}
export function record(value: unknown): IDataObject {
	check(
		value && typeof value === 'object' && !Array.isArray(value),
		'Expected an object. Check the fields or service response.',
	);
	return value as IDataObject;
}
export function text(value: unknown, label: string) {
	check(typeof value === 'string' && value.trim(), 'Provide a value for ' + label + '.');
	return value.trim();
}
export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}
export function id(value: unknown, label: string) {
	const key = text(value, label);
	check(isUuid(key), 'Use a UUID for ' + label + '.');
	return key.toLowerCase();
}
// Namespaced UUIDv8. A retried write retains its key even if a field was accidentally edited.
export function key(...parts: string[]) {
	const hex = createHash('sha256')
		.update(JSON.stringify(['fin3000-n8n-v1', ...parts]))
		.digest('hex');
	return hex.slice(0, 32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-8$3-a$4-$5');
}

export async function api(
	ctx: Context,
	path: string,
	body?: IDataObject,
	requestId?: string,
	probe = false,
): Promise<IDataObject> {
	const unknown = new Problem(
		'Response unavailable. Check Fin3000 before retrying with the same request reference.',
		'unknown',
	);
	let response;
	try {
		response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'fin3000Api', {
			url: 'https://api.fin3000.com/api/v1/integrations/' + path + '/',
			method: body ? 'POST' : 'GET',
			body,
			headers: requestId ? { 'Idempotency-Key': requestId } : {},
			json: true,
			disableFollowRedirect: true,
			maxRedirects: 0,
			timeout: 30000,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		});
	} catch {
		if (requestId) throw unknown;
		throw new NodeOperationError(
			ctx.getNode(),
			new Problem('Fin3000 could not be reached. Check the credential and connection.'),
		);
	}
	const status = response?.statusCode;
	const data = response?.body;
	if (status === 200 && data && typeof data === 'object' && !Array.isArray(data)) {
		if (probe) return { batch: data.batch };
		return data;
	}
	if (
		probe &&
		status === 422 &&
		Array.isArray(data?.errors) &&
		data.errors.length === 1 &&
		data.errors[0]?.code === 'object_not_visible'
	)
		return { missing: true };
	const messages: Record<number, string> = {
		400: 'Check the required fields, IDs and data types.',
		401: 'Check or renew your API key.',
		403: 'Check the action permissions and permitted companies for this API key.',
		404: 'The record is unavailable. Check its ID and the selected connection.',
		409: 'Check the existing request and its original values before retrying.',
		422: 'Check the input fields and the current record in Fin3000.',
		429: 'Wait for the API rate limit to reset before retrying the same request.',
	};
	if (requestId && (!messages[status] || status >= 500)) throw unknown;
	throw new Problem(
		'Fin3000 HTTP ' +
			(Number.isInteger(status) ? status : 'error') +
			'. ' +
			(messages[status] ?? 'Unexpected response. Check the connection.'),
	);
}
export async function connection(ctx: Context) {
	const info = await api(ctx, 'connection');
	check(
		info.kind === 'api_key' && Array.isArray(info.businessUnits),
		'Check the Fin3000 API key and its company access.',
	);
	return {
		all: info.allBusinessUnits === true,
		companies: info.businessUnits.map((unit) => {
			const u = record(unit);
			return { value: id(u.id, 'company ID'), name: text(u.name, 'company name') };
		}),
	};
}
export type Scope = Awaited<ReturnType<typeof connection>>;
export type Read = (name: string, fallback?: string | number | boolean | IDataObject) => unknown;
export function getCompany(op: string, read: Read, scope: Scope) {
	if (needsAll.includes(op))
		check(
			scope.all,
			'This action requires access to all companies. Check the credential permissions.',
		);
	if (!byCompany.includes(op) && !(op === 'listOpenItems' && read('side') === 'receivable')) return;
	const company = id(read('companyId'), 'company');
	const found = scope.companies.find((c) => c.value === company);
	check(found, 'The selected company is unavailable. Choose a company granted to this connection.');
	// These two endpoints echo the selected name, not its UUID.
	if (op === 'listTransactions' || op === 'listOpenItems')
		check(
			scope.companies.filter((c) => c.name === found.name).length === 1,
			'The API returns company names for this list. Check the duplicate company names in Fin3000.',
		);
	return found;
}
export type Company = ReturnType<typeof getCompany>;
function date(value: unknown, label: string) {
	const day = text(value, label);
	const instant = Date.parse(day);
	check(
		/^\d{4}-\d\d-\d\d$/.test(day) &&
			Number.isFinite(instant) &&
			new Date(instant).toISOString().startsWith(day),
		'Use a valid YYYY-MM-DD date for ' + label + '.',
	);
	return day;
}
function decimal(value: unknown, label: string) {
	check(
		typeof value === 'number' || typeof value === 'string',
		'Enter a decimal value for ' + label + '.',
	);
	const raw = String(value).trim();
	check(/^-?\d+(\.\d+)?$/.test(raw), 'Use a decimal point for ' + label + '.');
	return raw;
}
function invoiceLines(input: unknown) {
	const rows = record(input).item;
	check(
		Array.isArray(rows) && rows.length >= 1 && rows.length <= 50,
		'Provide 1 to 50 invoice lines.',
	);
	return rows.map((raw) => {
		const row = record(raw);
		const item: IDataObject = {
			title: text(row.title, 'line title'),
			quantity: decimal(row.quantity, 'quantity'),
			unitPrice: decimal(row.unitPrice, 'net unit price'),
		};
		if (row.unitType) item.unitType = text(row.unitType, 'unit');
		if (row.expectedTaxRate !== '' && row.expectedTaxRate !== undefined)
			item.expectedTaxRate = decimal(row.expectedTaxRate, 'VAT rate');
		return item;
	});
}
function customerDetails(read: Read, create: boolean) {
	const values = record(read('customer', {}));
	const details: IDataObject = {};
	for (const k of ['company', 'firstName', 'lastName', 'vatId'])
		if (k in values) details[k] = text(values[k], k);
	if ('paymentDueDays' in values) {
		check(
			Number.isInteger(values.paymentDueDays) && Number(values.paymentDueDays) >= 0,
			'Enter whole payment days.',
		);
		details.paymentDueDays = values.paymentDueDays;
	}
	for (const field of ['email', 'phone']) {
		const fieldId = field + 'Id';
		if (fieldId in values)
			check(!create && field in values, 'Use a contact ID only when editing the matching contact.');
		if (!(field in values)) continue;
		const value = text(values[field], field);
		details[field] = create
			? value
			: {
					[fieldId]: id(values[fieldId], fieldId),
					[field === 'phone' ? 'number' : 'email']: value,
				};
	}
	if (create) {
		check(details.company || details.lastName, 'Enter a company or last name.');
		const a = record(read('address', {}));
		if (Object.keys(a).length)
			details.billingAddress = {
				street: text(a.street, 'street'),
				city: text(a.city, 'city'),
				zipCode: text(a.zipCode, 'postal code'),
				country: text(a.country, 'country code').toUpperCase(),
			};
	}
	check(Object.keys(details).length, 'Select at least one customer field to change.');
	return details;
}
export function identity(op: string, read: Read, company: Company) {
	if (!writes.includes(op) && op !== 'uploadReceipt') return '';
	const mode = op === 'uploadReceipt' ? 'upload' : read('mode');
	check(
		(mode === 'upload' && op === 'uploadReceipt') || mode === 'preview' || mode === 'apply',
		'Select a valid mode.',
	);
	return key(op, company?.value ?? 'account', mode, text(read('reference'), 'Request Reference'));
}

export async function executeAction(
	ctx: IExecuteFunctions,
	op: string,
	read: Read,
	company: Company,
	reference: string,
) {
	const body: IDataObject = company ? { businessUnitId: company.value } : {};
	if (op === 'getInvoice' || op === 'getCustomer') {
		const invoice = op === 'getInvoice';
		const target = id(read(invoice ? 'invoiceId' : 'customerId'), 'record ID');
		const data = invoice
			? await api(ctx, 'invoices/' + target)
			: await api(ctx, 'operations/get-client', { clientId: target });
		check(data.id === target, 'Fin3000 returned another record.');
		return data;
	}
	if (op === 'getContext' || op === 'prepareReview') {
		const transactionId = id(read('transactionId'), 'transaction ID');
		if (op === 'getContext') {
			const context = await api(ctx, 'workflows/get-booking-context', {
				transactionIds: [transactionId],
			});
			check(
				context.contextIsFinancialApproval === false &&
					Array.isArray(context.transactions) &&
					context.transactions.length === 1 &&
					record(context.transactions[0]).transactionId === transactionId,
				'Unexpected booking context. Check the transaction in Fin3000.',
			);
			return context;
		}
		const accountNumber = read('accountNumber');
		check(
			typeof accountNumber === 'number' &&
				Number.isInteger(accountNumber) &&
				accountNumber > 0 &&
				accountNumber <= 99999,
			'Select a valid account for the preview.',
		);
		const review = await api(ctx, 'workflows/prepare-booking-review', {
			items: [{ operation: 'book', transactionId, accountNumber }],
		});
		const proposal = id(review.proposalId, 'review proposal ID');
		check(
			review.prepared === true &&
				review.reviewKind === 'transaction_booking' &&
				review.draftId === proposal &&
				typeof review.expiresAt === 'string' &&
				Date.parse(review.expiresAt) > Date.now() &&
				typeof review.expiresReason === 'string' &&
				review.expiresReason.trim() &&
				typeof review.reviewUrl === 'string' &&
				/^https:\/\/(?:[a-z0-9-]+\.)*fin3000\.com\/accounting\/booking-review\//i.test(
					review.reviewUrl,
				) &&
				review.reviewUrl.split('/').length === 6 &&
				review.reviewUrl.endsWith('/' + proposal) &&
				(review.transactionId === undefined || review.transactionId === transactionId),
			'Unexpected booking proposal. Check the review in Fin3000.',
		);
		return review;
	}
	if (writes.includes(op)) {
		const preview = read('mode') === 'preview';
		body.dryRun = preview;
		let path: string;
		if (op === 'createDraft') {
			path = 'create-invoice-draft';
			body.customerId = id(read('customerId'), 'customer ID');
			body.items = invoiceLines(read('lines'));
			if (read('documentDate', '')) body.documentDate = date(read('documentDate'), 'invoice date');
		} else if (op === 'createCustomer') {
			path = 'create-client';
			Object.assign(body, customerDetails(read, true), { clientType: 'customer' });
		} else {
			path = 'update-client';
			body.clientId = id(read('customerId'), 'customer ID');
			body.changes = customerDetails(read, false);
		}
		const result = await api(ctx, 'operations/' + path, body, reference);
		const uncertain = new Problem(
			'Result not confirmed. Inspect Fin3000 before retrying.',
			'unknown',
		);
		if (preview) {
			if (
				result.saved === true ||
				result.executed === true ||
				!(
					result.actionPreview ||
					result.previewText ||
					result.saved === false ||
					result.executed === false
				)
			)
				throw uncertain;
		} else {
			if (result.saved !== true || result.executed === false || !isUuid(result.id)) throw uncertain;
			if (
				op === 'createDraft' &&
				(result.state !== 'draft' ||
					result.businessUnitId !== company?.value ||
					result.customerId !== body.customerId ||
					result.documentId !== result.id ||
					!Array.isArray(body.items) ||
					result.itemCount !== body.items.length)
			)
				throw uncertain;
			if (op === 'updateCustomer' && result.id !== body.clientId) throw uncertain;
		}
		return { ...result, requestId: reference, mode: preview ? 'preview' : 'apply' };
	}
	const pageSize = read('pageSize', 50);
	check(
		typeof pageSize === 'number' && Number.isInteger(pageSize) && pageSize > 0 && pageSize <= 50,
		'Page size must be 1 to 50.',
	);
	body.pageSize = pageSize;
	if (read('cursor', '')) body.cursor = text(read('cursor'), 'cursor');
	if (op !== 'listOpenItems' && read('query', '')) body.query = text(read('query'), 'search term');
	let path: string;
	if (op === 'searchCustomers') {
		path = 'search-clients';
		body.kind = 'customer';
	} else if (op === 'listTransactions') {
		path = 'search-transactions';
		body.dateFrom = date(read('dateFrom'), 'from date');
		body.dateTo = date(read('dateTo'), 'to date');
		check(body.dateFrom <= body.dateTo, 'From Date must be on or before To Date.');
		if (read('noDocument', false)) body.hasDocument = false;
	} else {
		check(op === 'listOpenItems', 'Select a supported Fin3000 action.');
		path = 'list-open-items';
		const side = read('side');
		check(side === 'payable' || side === 'receivable', 'Select a valid side.');
		body.side = side;
		body.overdueOnly = read('overdueOnly', false) === true;
		if (read('asOf', '')) body.asOf = date(read('asOf'), 'as of date');
	}
	const page = await api(ctx, 'operations/' + path, body);
	check(
		Array.isArray(page.results) &&
			page.countReturned === page.results.length &&
			typeof page.truncated === 'boolean',
		'Unexpected result page.',
	);
	if (page.truncated)
		check(
			typeof page.nextCursor === 'string' &&
				page.nextCursor.trim() &&
				page.nextCursor.trim() !== body.cursor,
			'Pagination stopped. Check the result in Fin3000.',
		);
	if (company && op !== 'searchCustomers') {
		const units = page.businessUnitsIncluded;
		check(
			Array.isArray(units) &&
				units.length === 1 &&
				(units[0] === company.name || units[0] === company.value) &&
				page.results.every((r) => {
					const row = record(r);
					return row.businessUnitId === undefined || row.businessUnitId === company.value;
				}),
			'Unexpected company in the response.',
		);
	}
	if (op === 'listOpenItems') check(page.side === body.side, 'Unexpected open item type.');
	return {
		...page,
		status: page.truncated ? 'partial' : page.countReturned ? 'complete' : 'empty',
	};
}
