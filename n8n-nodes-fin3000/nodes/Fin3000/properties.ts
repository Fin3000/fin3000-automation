import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

export const writes = ['createCustomer', 'updateCustomer', 'createDraft'];
export const lists = ['searchCustomers', 'listTransactions', 'listOpenItems'];
export const needsAll = [
	'getCustomer',
	'createCustomer',
	'updateCustomer',
	'listTransactions',
	'listOpenItems',
	'getContext',
	'prepareReview',
];
export const byCompany = [
	'searchCustomers',
	'listTransactions',
	'createDraft',
	'uploadReceipt',
	'getStatus',
];
const choose = (operation: string[]) => ({ show: { operation } });
const options = (values: [string, string][]): INodePropertyOptions[] =>
	values.map(([name, value]) => ({ name, value }));
function actions(resource: string, entries: [string, string, string][]): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		default: String(entries[0][1]),
		options: entries.map(([name, value, action]) => ({ name, value, action })),
	};
}
function field(
	name: string,
	displayName: string,
	ops: string[],
	description: string,
	required = true,
): INodeProperties {
	return {
		name,
		displayName,
		type: 'string',
		displayOptions: choose(ops),
		default: '',
		description,
		required,
	};
}
const company: INodeProperties = {
	displayName: 'Company Name or ID',
	name: 'companyId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getCompanies' },
	required: true,
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	displayOptions: {
		show: { operation: [...byCompany, 'listOpenItems'] },
		hide: { side: ['payable'] },
	},
};

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		default: 'invoice',
		options: options([
			['Bank Transaction', 'transaction'],
			['Booking', 'booking'],
			['Customer', 'customer'],
			['Invoice', 'invoice'],
			['Open Item', 'openItem'],
			['Receipt', 'receipt'],
		]),
	},
	actions('transaction', [['Search', 'listTransactions', 'Search bank transactions']]),
	actions('booking', [
		['Get Context', 'getContext', 'Get booking context'],
		['Prepare Review', 'prepareReview', 'Prepare a booking review'],
	]),
	actions('customer', [
		['Create', 'createCustomer', 'Create a customer'],
		['Get', 'getCustomer', 'Get a customer'],
		['Search', 'searchCustomers', 'Search customers'],
		['Update', 'updateCustomer', 'Update a customer'],
	]),
	actions('invoice', [
		['Create Draft', 'createDraft', 'Create an invoice draft'],
		['Get', 'getInvoice', 'Get an issued invoice'],
	]),
	actions('openItem', [['Get Many', 'listOpenItems', 'Get open items']]),
	actions('receipt', [
		['Upload', 'uploadReceipt', 'Upload a receipt'],
		['Get Status', 'getStatus', 'Get receipt status'],
	]),
	{
		displayName:
			'This action requires access to all companies. A company filter only narrows the request.',
		name: 'scopeNotice',
		type: 'notice',
		displayOptions: choose(needsAll),
		default: '',
	},
	{
		displayName: 'Side',
		name: 'side',
		type: 'options',
		displayOptions: choose(['listOpenItems']),
		default: 'receivable',
		options: options([
			['Receivables (One Company)', 'receivable'],
			['Payables (Whole Account)', 'payable'],
		]),
	},
	company,
	{
		displayName: 'Mode',
		name: 'mode',
		type: 'options',
		displayOptions: choose(writes),
		default: 'preview',
		options: [
			{ name: 'Preview', value: 'preview', description: 'Validate without saving' },
			{
				name: 'Apply',
				value: 'apply',
				description: 'Save the customer change or invoice draft in Fin3000',
			},
		],
	},
	{
		...field(
			'reference',
			'Request Reference',
			[...writes, 'uploadReceipt'],
			'Use a unique, stable source ID per input. Reuse it only for identical retries. Preview and Apply use separate keys.',
		),
		placeholder: 'e.g. {{ $json.orderId }}',
	},
	field(
		'customerId',
		'Customer ID',
		['getCustomer', 'updateCustomer', 'createDraft'],
		'The ID from Search Customers',
	),
	{
		displayName: 'Customer Details',
		name: 'customer',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: choose(['createCustomer', 'updateCustomer']),
		description:
			'Supply a company or a person when creating a customer. Only selected fields change on update.',
		options: [
			{ displayName: 'Company', name: 'company', type: 'string', default: '' },
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				default: '',
				placeholder: 'name@email.com',
			},
			{
				displayName: 'Email ID',
				name: 'emailId',
				type: 'string',
				default: '',
				description: 'For updates, select the existing email ID returned by Get Customer',
			},
			{ displayName: 'First Name', name: 'firstName', type: 'string', default: '' },
			{ displayName: 'Last Name', name: 'lastName', type: 'string', default: '' },
			{
				displayName: 'Payment Due Days',
				name: 'paymentDueDays',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 14,
			},
			{ displayName: 'Phone', name: 'phone', type: 'string', default: '' },
			{
				displayName: 'Phone ID',
				name: 'phoneId',
				type: 'string',
				default: '',
				description: 'For updates, use the existing phone ID returned by Get Customer',
			},
			{ displayName: 'VAT ID', name: 'vatId', type: 'string', default: '' },
		],
	},
	{
		displayName: 'Billing Address',
		name: 'address',
		type: 'collection',
		placeholder: 'Add Address Field',
		default: {},
		displayOptions: choose(['createCustomer']),
		options: [
			{ displayName: 'City', name: 'city', type: 'string', default: '' },
			{ displayName: 'Country Code', name: 'country', type: 'string', default: 'DE' },
			{ displayName: 'Postal Code', name: 'zipCode', type: 'string', default: '' },
			{ displayName: 'Street', name: 'street', type: 'string', default: '' },
		],
	},
	field('invoiceId', 'Invoice ID', ['getInvoice'], 'ID of a finalized outgoing invoice'),
	field(
		'documentDate',
		'Invoice Date',
		['createDraft'],
		'YYYY-MM-DD. Leave blank for the server default.',
		false,
	),
	{
		displayName: 'Line Items',
		name: 'lines',
		type: 'fixedCollection',
		default: {},
		required: true,
		displayOptions: choose(['createDraft']),
		typeOptions: { multipleValues: true, sortable: true },
		placeholder: 'Add Line Item',
		options: [
			{
				name: 'item',
				displayName: 'Line Item',
				values: [
					{
						displayName: 'Expected VAT Rate (%)',
						name: 'expectedTaxRate',
						type: 'string',
						default: '',
						description: 'Optional check against the rate calculated by Fin3000',
					},
					{
						displayName: 'Net Unit Price',
						name: 'unitPrice',
						type: 'string',
						default: '',
						placeholder: '100.00',
						required: true,
					},
					{
						displayName: 'Quantity',
						name: 'quantity',
						type: 'string',
						default: '1',
						required: true,
					},
					{
						displayName: 'Title',
						name: 'title',
						type: 'string',
						default: '',
						required: true,
					},
					{
						displayName: 'Unit',
						name: 'unitType',
						type: 'string',
						default: '',
					},
				],
			},
		],
	},
	field(
		'query',
		'Search Term',
		['searchCustomers', 'listTransactions'],
		'Optional term to narrow the results',
		false,
	),
	field('dateFrom', 'From Date', ['listTransactions'], 'First day, YYYY-MM-DD'),
	field('dateTo', 'To Date', ['listTransactions'], 'Last day, YYYY-MM-DD'),
	{
		displayName: 'Missing Receipt Only',
		name: 'noDocument',
		type: 'boolean',
		displayOptions: choose(['listTransactions']),
		default: false,
		description: 'Whether to only include transactions without a linked document',
	},
	{
		displayName: 'Overdue Only',
		name: 'overdueOnly',
		type: 'boolean',
		displayOptions: choose(['listOpenItems']),
		default: false,
		description: 'Whether to only include overdue items',
	},
	field('asOf', 'As of Date', ['listOpenItems'], 'Optional cutoff date, YYYY-MM-DD', false),
	{
		displayName: 'Page Size',
		name: 'pageSize',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 50 },
		default: 50,
		displayOptions: choose(lists),
	},
	field(
		'cursor',
		'Cursor',
		lists,
		'Leave empty to start. For the next page, use nextCursor from the previous result with the same filters.',
		false,
	),
	{
		displayName:
			'This reads the accounting context and prepares a review only. No entry is posted.',
		name: 'bookingNotice',
		type: 'notice',
		displayOptions: choose(['getContext', 'prepareReview']),
		default: '',
	},
	field(
		'transactionId',
		'Transaction ID',
		['getContext', 'prepareReview'],
		'ID of the bank transaction to review across the account',
	),
	{
		displayName: 'Account Number',
		name: 'accountNumber',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 99999 },
		displayOptions: choose(['prepareReview']),
		required: true,
		default: 0,
		description: 'Select a DATEV account for the preview of a transaction with a linked invoice',
	},
	field(
		'batchId',
		'Batch ID',
		['getStatus'],
		'Use the batch ID, company and credential from the original upload',
	),
	{
		...field(
			'binaryField',
			'Input Binary Field',
			['uploadReceipt'],
			'The name of the binary field containing a PDF, XML, PNG or JPEG up to 10 MiB',
		),
		default: 'data',
	},
	{
		displayName: 'Resume Only',
		name: 'resumeOnly',
		type: 'boolean',
		default: false,
		displayOptions: choose(['uploadReceipt']),
		description:
			'Whether to complete a previous upload without transferring bytes. Supply the same original, company and reference.',
	},
];
