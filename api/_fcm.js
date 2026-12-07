'use strict';

const { getFirebaseMessagingAccessToken, getFirebaseProjectId } = require('./_firebase-admin-auth');

const TOPIC = 'all';
const TIMEOUT_MS = 7000;

const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);

function messageData(item) {
  return {
    id: text(item.id, 80),
    title: text(item.title, 100),
    message: text(item.message, 600),
    type: text(item.type, 30),
    priority: text(item.priority, 20),
    link: text(item.link, 500),
    imageUrl: text(item.imageUrl, 800),
    publishedAt: String(Number(item.publishedAt) || Date.now())
  };
}

async function sendNotification(item, options = {}) {
  const projectId = getFirebaseProjectId();
  if (!projectId) return { ok: false, error: 'fcm_project_missing' };

  let token;
  try {
    token = await getFirebaseMessagingAccessToken();
  } catch (error) {
    return { ok: false, error: 'fcm_auth_failed' };
  }
  if (!token) return { ok: false, error: 'fcm_auth_missing' };

  const data = messageData(item);
  const image = /^https:\/\//i.test(data.imageUrl) ? data.imageUrl : '';
  const target = options.token ? { token: text(options.token, 4096) } : { topic: TOPIC };
  const body = {
    message: {
      ...target,
      notification: {
        title: text(item.title, 100) || 'XcreenFlix',
        body: text(item.message, 600) || 'Nova notificação'
      },
      data,
      android: {
        priority: 'high',
        ttl: '3600s',
        notification: {
          channel_id: 'xf_content',
          icon: 'ic_stat_xf',
          tag: data.id,
          color: '#E50914',
          ...(image ? { image } : {})
        }
      }
    }
  };
  if (options.validateOnly) body.validate_only = true;

  let response;
  try {
    response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(body)
    });
  } catch (error) {
    return { ok: false, error: 'fcm_unreachable' };
  }

  const raw = await response.text().catch(() => '');
  if (!response.ok) {
    return { ok: false, status: response.status, error: raw.slice(0, 300) || 'fcm_rejected' };
  }

  let name = '';
  try {
    const data = JSON.parse(raw);
    name = data && data.name ? String(data.name) : '';
  } catch {}

  return { ok: true, name };
}

module.exports = { sendNotification };
