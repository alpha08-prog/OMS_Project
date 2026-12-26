/* Read-only inventory for the File Store / legacy Cron retirement.
 * Run from backend: node scripts/audit-catalyst-eol.js [Development|Production]
 * OAuth credentials come from the existing .env / OMS_* environment variables.
 * Only the OAuth token exchange uses POST; resource requests are all GETs.
 */
const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

function env(...names) {
  return names.map((name) => process.env[name]?.trim()).find(Boolean);
}

async function main() {
  const environment = process.argv[2] || 'Development';
  if (!['Development', 'Production'].includes(environment) || process.argv.length > 3) {
    throw new Error('Usage: node scripts/audit-catalyst-eol.js [Development|Production]');
  }
  const projectId = env('OMS_CATALYST_PROJECT_ID', 'CATALYST_PROJECT_ID');
  const rc = JSON.parse(fs.readFileSync(path.join(__dirname, '../../.catalystrc'), 'utf8'));
  const project = rc.projects.find((item) => String(item.id) === projectId);
  if (!project) throw new Error('OAuth project does not match a project in .catalystrc.');
  const clientId = env('OMS_CATALYST_CLIENT_ID', 'CATALYST_CLIENT_ID');
  const clientSecret = env('OMS_CATALYST_CLIENT_SECRET', 'CATALYST_CLIENT_SECRET');
  const refreshToken = env('OMS_CATALYST_REFRESH_TOKEN', 'CATALYST_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) throw new Error('Catalyst OAuth credentials are missing.');
  const accounts = env('OMS_ZOHO_ACCOUNTS_URL', 'X_ZOHO_CATALYST_ACCOUNTS_URL') || 'https://accounts.zoho.in';
  const api = env('OMS_ZOHO_CONSOLE_URL', 'X_ZOHO_CATALYST_CONSOLE_URL') || 'https://api.catalyst.zoho.in';
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), projectId, environment }));
  const tokenResponse = await fetch(new URL('/oauth/v2/token', accounts), {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId,
      client_secret: clientSecret, refresh_token: refreshToken }),
    signal: AbortSignal.timeout(20_000),
  });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.access_token) {
    // Never log raw OAuth responses, credentials, or access tokens.
    throw new Error(`OAuth failed (${tokenResponse.status}, ${token.error || 'no access token'}).`);
  }
  async function get(endpoint, query = {}) {
    const url = new URL(`/baas/v1/project/${projectId}${endpoint}`, api);
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token.access_token}`,
        'X-Catalyst-Environment': environment },
      signal: AbortSignal.timeout(20_000),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || json?.status !== 'success' || json.data === undefined) {
      throw new Error(`HTTP ${response.status}: ${json?.data?.error_code || json?.data?.code || 'unrecognized response'}`);
    }
    return json.data;
  }
  const checks = [
    ['legacyFileStore', '/folder'],
    ['legacyCron', '/cron'],
    ['stratusBuckets', '/bucket'],
    ['jobSchedulingCrons', '/job_scheduling/cron'],
  ];
  const results = await Promise.allSettled(checks.map(async ([name, endpoint]) => {
    const items = await get(endpoint);
    if (!Array.isArray(items)) throw new Error('Expected an inventory array; result is unknown.');
    // Resource names/IDs only. Job targets can contain credentials and are omitted.
    return { name, count: items.length, resources: items.map((item) => ({
      id: item.id, name: item.folder_name || item.cron_name || item.bucket_name || item.name,
    })) };
  }));
  let incomplete = false;
  let legacyResources = false;
  results.forEach((result, index) => {
    const name = checks[index][0];
    if (result.status === 'fulfilled') {
      console.log(JSON.stringify(result.value));
      if (index < 2 && result.value.count > 0) legacyResources = true;
    } else {
      incomplete = true;
      console.log(JSON.stringify({ name, status: 'UNKNOWN', error: result.reason.message }));
    }
  });
  console.log(JSON.stringify({ result: incomplete ? 'INCOMPLETE' : legacyResources ? 'REVIEW_LEGACY_RESOURCES' : 'NO_LEGACY_RESOURCES' }));
  process.exitCode = incomplete ? 1 : legacyResources ? 2 : 0;
}

main().catch((error) => {
  console.error(`Audit incomplete: ${error.cause?.code || error.message}`);
  process.exitCode = 1;
});
