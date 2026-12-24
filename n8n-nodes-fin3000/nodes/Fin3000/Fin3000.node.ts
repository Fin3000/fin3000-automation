import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IDataObject,
} from 'n8n-workflow';
import { properties } from './properties';
import {
	check,
	connection,
	executeAction,
	getCompany,
	id,
	identity,
	Problem,
	text,
	type Company,
	type Read,
} from './requests';
import { getStatus, uploadReceipt } from './upload';

type Job = { op: string; read: Read; company: Company; reference: string };
function safe(error: unknown): Problem {
	if (error instanceof NodeOperationError && error.cause instanceof Problem) return error.cause;
	return error instanceof Problem
		? error
		: new Problem('Check the input fields, binary file and connection.');
}
export class Fin3000 implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Fin3000',
		name: 'fin3000',
		icon: { light: 'file:fin3000.png', dark: 'file:fin3000.png' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Manage German accounting, customers, receipts and invoices in Fin3000',
		defaults: { name: 'Fin3000' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fin3000Api', required: true }],
		properties,
		usableAsTool: true,
	};
	methods = {
		loadOptions: {
			async getCompanies(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				try {
					const { companies } = await connection(this);
					check(companies.length, 'No company was granted. Check the API key in Fin3000.');
					return companies.map((c) => ({ name: c.name + ' (' + c.value + ')', value: c.value }));
				} catch (error) {
					throw new NodeOperationError(this.getNode(), safe(error).message);
				}
			},
		},
	};
	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const inputs = this.getInputData();
		if (!inputs.length) return [[]];
		const output: INodeExecutionData[] = [];
		let scope;
		try {
			scope = await connection(this);
		} catch (error) {
			const problem = safe(error);
			if (!this.continueOnFail())
				throw new NodeOperationError(this.getNode(), problem.message, { itemIndex: 0 });
			return [
				inputs.map((_, item) => ({
					json: { status: problem.status, error: problem.message, itemIndex: item },
					pairedItem: { item },
				})),
			];
		}
		// Reject duplicate references in a single run before making any change.
		const seen = new Set<string>(),
			duplicates = new Set<string>();
		const jobs = inputs.map((_, i): Job | Problem => {
			try {
				const params = new Map<string, unknown>();
				const read: Read = (name, fallback) => {
					if (!params.has(name)) params.set(name, this.getNodeParameter(name, i, fallback));
					return params.get(name);
				};
				const op = text(read('operation'), 'operation');
				const company = getCompany(op, read, scope);
				const reference = identity(op, read, company);
				if (reference && seen.has(reference)) duplicates.add(reference);
				if (reference) seen.add(reference);
				return { op, read, company, reference };
			} catch (error) {
				return safe(error);
			}
		});
		const errors = jobs.map((job) =>
			job instanceof Problem
				? job
				: duplicates.has(job.reference)
					? new Problem('Duplicate request reference. Use a unique source ID for each input item.')
					: undefined,
		);
		const first = errors.findIndex(Boolean);
		if (first >= 0 && !this.continueOnFail())
			throw new NodeOperationError(this.getNode(), errors[first]!.message, { itemIndex: first });
		for (const [i, job] of jobs.entries()) {
			try {
				if (job instanceof Problem) throw job;
				if (errors[i]) throw errors[i];
				const { op, read, company, reference } = job;
				let json: IDataObject;
				if (op === 'uploadReceipt' || op === 'getStatus') {
					check(company, 'Select the company that owns this receipt.');
					json =
						op === 'uploadReceipt'
							? await uploadReceipt(this, i, read, company.value, reference)
							: await getStatus(this, {
									businessUnitId: company.value,
									batchId: id(read('batchId'), 'batch ID'),
								});
				} else {
					json = await executeAction(this, op, read, company, reference);
				}
				output.push({ json, pairedItem: { item: i } });
			} catch (error) {
				const failure = safe(error);
				if (!this.continueOnFail())
					throw new NodeOperationError(this.getNode(), failure.message, { itemIndex: i });
				const json: IDataObject = { status: failure.status, error: failure.message, itemIndex: i };
				if (failure.batchId) json.batchId = failure.batchId;
				if (!(job instanceof Problem) && job.reference) json.requestId = job.reference;
				output.push({ json, pairedItem: { item: i } });
			}
		}
		return [output];
	}
}
