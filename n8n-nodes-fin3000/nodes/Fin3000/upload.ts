import { NodeOperationError } from 'n8n-workflow';
import { createHash, randomUUID } from 'node:crypto';
import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { api, check, id, isUuid, key, Problem, record, text, type Read } from './requests';

const destination = 'https://fsn1.your-objectstorage.com/quarantine-api';
const formFields = [
	'key',
	'Content-Type',
	'x-amz-meta-intake-item',
	'x-amz-algorithm',
	'x-amz-credential',
	'x-amz-date',
	'policy',
	'x-amz-signature',
];
const types: Record<string, string> = {
	pdf: 'application/pdf',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	xml: 'application/xml',
};
const limit = 10 * 1024 * 1024;
type Ref = { businessUnitId: string; batchId: string };
function itemIn(data: IDataObject, ref: Ref, itemId?: string, clientItemId?: string) {
	const batch = record(data.batch);
	check(
		batch.id === ref.batchId && batch.businessUnit === ref.businessUnitId,
		'Unexpected company or batch in the upload response.',
	);
	check(
		Array.isArray(batch.items) && batch.items.length === 1,
		'Select a single-file upload batch.',
	);
	const item = record(batch.items[0]);
	check(
		!itemId || (item.id === itemId && item.clientItemId === clientItemId),
		'Fin3000 returned another upload item.',
	);
	text(item.state, 'item state');
	return item;
}

export async function getStatus(
	ctx: IExecuteFunctions,
	ref: Ref,
	itemId?: string,
	clientItemId?: string,
) {
	const result = await api(ctx, 'operations/get-bookkeeping-upload-status', ref);
	const item = itemIn(result, ref, itemId, clientItemId);
	if (item.invoiceId != null && !isUuid(item.invoiceId)) {
		throw new Problem(
			'Invalid receipt reference. Check the batch in Fin3000.',
			'unknown',
			ref.batchId,
		);
	}
	return {
		...ref,
		itemId: id(item.id, 'item ID'),
		status: item.state === 'done' && !item.invoiceId ? 'check_publication' : item.state,
		fileId: item.fileId ?? null,
		invoiceId: item.invoiceId ?? null,
		errorCode: item.errorCode ?? item.analysisErrorCode ?? null,
	};
}

async function transfer(
	ctx: IExecuteFunctions,
	upload: IDataObject,
	bytes: Buffer,
	fileName: string,
	mime: string,
	itemId: string,
	clientItemId: string,
) {
	check(
		(upload.url === destination || upload.url === destination + '/') &&
			upload.itemId === itemId &&
			upload.clientItemId === clientItemId,
		'Unexpected upload target. Request new upload instructions.',
	);
	check(
		typeof upload.expiresAt === 'string' && Date.parse(upload.expiresAt) > Date.now() + 5000,
		'Expired upload instructions. Retry with the original file and reference.',
	);
	check(
		typeof upload.minimumBytes === 'number' &&
			typeof upload.maximumBytes === 'number' &&
			upload.minimumBytes <= bytes.length &&
			upload.maximumBytes >= bytes.length,
		'Upload size outside the authorized range.',
	);
	const fields = record(upload.fields);
	check(
		Object.keys(fields).length === formFields.length &&
			formFields.every((k) => typeof fields[k] === 'string' && fields[k] !== ''),
		'Invalid signed form fields.',
	);
	check(
		fields['Content-Type'] === mime &&
			fields['x-amz-meta-intake-item'] === itemId &&
			fields['x-amz-algorithm'] === 'AWS4-HMAC-SHA256' &&
			typeof fields.key === 'string' &&
			/^incoming\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9-]{36}\/payload$/.test(
				fields.key,
			) &&
			fields.key.split('/')[2] === itemId,
		'Storage fields do not match the file.',
	);
	// Use raw bytes: signed keys must keep their spelling and the file must be the last part.
	const boundary = 'n8n-' + randomUUID();
	const parts = formFields
		.map(
			(k) =>
				'--' +
				boundary +
				'\r\nContent-Disposition: form-data; name="' +
				k +
				'"\r\n\r\n' +
				fields[k] +
				'\r\n',
		)
		.join('');
	const header =
		parts +
		'--' +
		boundary +
		'\r\nContent-Disposition: form-data; name="file"; filename="' +
		fileName +
		'"\r\nContent-Type: ' +
		mime +
		'\r\n\r\n';
	const body = Buffer.concat([
		Buffer.from(header),
		bytes,
		Buffer.from('\r\n--' + boundary + '--\r\n'),
	]);
	let result;
	try {
		result = await ctx.helpers.httpRequest({
			url: upload.url,
			method: 'POST',
			disableFollowRedirect: true,
			maxRedirects: 0,
			timeout: 120000,
			headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary },
			body,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		});
	} catch {
		throw new NodeOperationError(
			ctx.getNode(),
			new Problem('Storage response unknown. Use Resume Only with the same original.', 'unknown'),
		);
	}
	if (![200, 201, 204].includes(result?.statusCode))
		throw new Problem('Transfer not confirmed. Check the batch before resuming.', 'unknown');
}

export async function uploadReceipt(
	ctx: IExecuteFunctions,
	i: number,
	read: Read,
	businessUnitId: string,
	reference: string,
) {
	const field = text(read('binaryField'), 'input binary field');
	const meta = ctx.helpers.assertBinaryData(i, field);
	const name = text(meta.fileName, 'file name').normalize('NFC');
	check(
		name.length <= 200 && !/[\\/"\p{Cc}]/u.test(name),
		'Use a plain file name up to 200 characters.',
	);
	const extension = name.match(/\.(pdf|xml|png|jpe?g)$/i)?.[1]?.toLowerCase();
	check(extension, 'Select a PDF, XML, PNG or JPEG file.');
	const contentType = types[extension];
	check(
		!meta.mimeType ||
			[contentType, 'application/octet-stream'].includes(meta.mimeType) ||
			(extension === 'xml' && meta.mimeType === 'text/xml'),
		'Check the file extension and its MIME type.',
	);
	check(!meta.bytes || Number(meta.bytes) <= limit, 'Maximum file size is 10 MiB.');
	const bytes = await ctx.helpers.getBinaryDataBuffer(i, field);
	check(bytes.length > 0 && bytes.length <= limit, 'Choose a non-empty file up to 10 MiB.');
	const prefix = bytes.subarray(0, 128);
	const matches: Record<string, boolean> = {
		pdf: prefix.subarray(0, 5).toString() === '%PDF-',
		png: prefix.toString('hex', 0, 8) === '89504e470d0a1a0a',
		jpg: prefix.toString('hex', 0, 3) === 'ffd8ff',
		xml: prefix.toString('utf8').trimStart().startsWith('<'),
	};
	check(
		matches[extension === 'jpeg' ? 'jpg' : extension],
		'File contents do not match the extension.',
	);
	const original = key(reference, name, createHash('sha256').update(bytes).digest('hex'));
	const clientBatchId = key('batch', original),
		clientItemId = key('item', original);
	const manifest = {
		businessUnitId,
		clientBatchId,
		items: [{ name, clientItemId, size: bytes.length, contentType }],
	};
	const prepared = await api(
		ctx,
		'workflows/prepare-bookkeeping-upload',
		manifest,
		key('prepare', original),
	);
	const batch = record(prepared.batch);
	check(batch.clientBatchId === clientBatchId, 'Unexpected client batch reference.');
	const ref = { businessUnitId, batchId: id(batch.id, 'batch ID') };
	const item = itemIn(prepared, ref);
	const itemId = id(item.id, 'item ID');
	check(
		item.clientItemId === clientItemId &&
			item.name === name &&
			item.contentType === contentType &&
			item.expectedSize === bytes.length,
		'Unexpected original in the upload response.',
	);
	let awaitingConfirmation = false;
	try {
		if (item.state === 'declared') {
			const order = { ...ref, items: [{ itemId, clientItemId }] };
			const finish = (probe: boolean) =>
				api(ctx, 'workflows/complete-bookkeeping-upload', order, key('complete', original), probe);
			let result = await finish(true);
			if (result.missing === true) {
				check(
					!read('resumeOnly', false),
					'Original not visible. Check the batch before disabling Resume Only.',
				);
				check(
					Array.isArray(prepared.uploads) && prepared.uploads.length === 1,
					'Request fresh instructions for this upload.',
				);
				await transfer(
					ctx,
					record(prepared.uploads[0]),
					bytes,
					name,
					contentType,
					itemId,
					clientItemId,
				);
				awaitingConfirmation = true;
				result = await finish(false);
			}
			awaitingConfirmation = true;
			check(
				itemIn(result, ref, itemId, clientItemId).state !== 'declared',
				'Completion pending. Read the batch status.',
			);
		}
		return await getStatus(ctx, ref, itemId, clientItemId);
	} catch (caught) {
		const e = caught instanceof NodeOperationError ? caught.cause : caught;
		const reason =
			e instanceof Problem ? e.message : 'Unexpected transfer response. Check the batch.';
		throw new NodeOperationError(
			ctx.getNode(),
			new Problem(
				reason + ' Batch ID: ' + ref.batchId,
				!awaitingConfirmation && e instanceof Problem ? e.status : 'unknown',
				ref.batchId,
			),
		);
	}
}
