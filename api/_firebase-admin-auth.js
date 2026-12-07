'use strict';

const crypto = require('crypto');
const SCOPES = [
  'https://www.googleapis.com/auth/firebase.database',
  'https://www.googleapis.com/auth/userinfo.email'
];
const MESSAGING_SCOPES = [
  'https://www.googleapis.com/auth/firebase.messaging'
];
let jwtClient = null;
let cachedConfigFingerprint = '';
let initializationError = null;
let messagingClient = null;
let messagingFingerprint = '';

function normalizeRaw(raw) {
  let value = String(raw || '').trim().replace(/^\uFEFF/, '');
  if (!value) return '';
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const unwrapped = JSON.parse(value);
      if (typeof unwrapped === 'string') value = unwrapped.trim();
    } catch {}
  } else if (value.startsWith("'") && value.endsWith("'")) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function loadServiceAccount() {
  const raw = normalizeRaw(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (!raw) return null;

  let credentials;
  try {
    credentials = JSON.parse(raw);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON');
  }

  if (
    !credentials ||
    credentials.type !== 'service_account' ||
    typeof credentials.client_email !== 'string' ||
    typeof credentials.private_key !== 'string' ||
    typeof credentials.project_id !== 'string'
  ) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account fields');
  }

  credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');

  return credentials;
}

function getClient() {
  const credentials = loadServiceAccount();
  if (!credentials) return null;

  // Recreate the client if the configured service account changes.
  const fingerprint = crypto.createHash('sha256').update(`${credentials.client_email}:${credentials.project_id}:${credentials.private_key}`).digest('hex');
  if (jwtClient && cachedConfigFingerprint === fingerprint) return jwtClient;

  const { JWT } = require('google-auth-library');
  jwtClient = new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: SCOPES
  });
  cachedConfigFingerprint = fingerprint;
  initializationError = null;
  return jwtClient;
}

async function getFirebaseAdminAccessToken() {
  try {
    const client = getClient();
    if (client) {
      const result = await client.getAccessToken();
      const token = typeof result === 'string' ? result : result && result.token;
      if (!token) throw new Error('Google Auth did not return an access token');
      return token;
    }
  } catch (error) {
    initializationError = error;
    throw error;
  }

  return null;
}

function getMessagingClient() {
  const credentials = loadServiceAccount();
  if (!credentials) return null;

  const fingerprint = crypto.createHash('sha256').update(`${credentials.client_email}:${credentials.project_id}:${credentials.private_key}`).digest('hex');
  if (messagingClient && messagingFingerprint === fingerprint) return messagingClient;

  const { JWT } = require('google-auth-library');
  messagingClient = new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: MESSAGING_SCOPES
  });
  messagingFingerprint = fingerprint;
  return messagingClient;
}

async function getFirebaseMessagingAccessToken() {
  const client = getMessagingClient();
  if (!client) return null;
  const result = await client.getAccessToken();
  const token = typeof result === 'string' ? result : result && result.token;
  if (!token) throw new Error('Google Auth did not return a messaging access token');
  return token;
}

function getFirebaseProjectId() {
  const credentials = loadServiceAccount();
  return credentials ? credentials.project_id : '';
}

module.exports = {
  getFirebaseAdminAccessToken,
  getFirebaseMessagingAccessToken,
  getFirebaseProjectId
};
