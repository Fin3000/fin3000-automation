import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

export class Fin3000Api implements ICredentialType {
	name = 'fin3000Api';
	displayName = 'Fin3000 API';
	icon: Icon = {
		light: 'file:../nodes/Fin3000/fin3000.png',
		dark: 'file:../nodes/Fin3000/fin3000.png',
	};
	documentationUrl =
		'https://github.com/Fin3000/fin3000-automation/tree/main/n8n-nodes-fin3000#credentials';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create a key in Fin3000 under Webhooks & API. Paste the key without the Bearer prefix.',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.fin3000.com/api/v1/integrations',
			url: '/connection/',
			method: 'GET',
			disableFollowRedirect: true,
		},
	};
}
