# KukaPay Paga forwarder

Replace the existing `api/forward.js` and `package.json` in the `kukapay-paga-proxy` repository with these files, then redeploy the same Vercel project.

Required Vercel environment variables:

- `FIXIE_URL`: supplied by the connected Fixie integration.
- `PROXY_SECRET_KEY`: must exactly match KukaPay's saved `PAGA_PROXY_SECRET`.

The forwarder only accepts POST requests with the shared secret. It permits only KukaPay's bank directory, account-name enquiry, withdrawal submission and withdrawal status operations on `https://www.mypaga.com/paga-webservices/business-rest/secured/`.

It passes Paga's HTTP status and response body back unchanged. Forwarding failures return a generic error without credentials or internal connection details. The application treats these failures and timeouts as unknown outcomes, so it must requery rather than retry or refund a possibly accepted withdrawal.

Run `npm test` to check the request restrictions before deploying.
