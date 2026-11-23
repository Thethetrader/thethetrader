const crypto = require('crypto');

const STREAM_API_KEY = process.env.GETSTREAM_API_KEY;
const STREAM_API_SECRET = process.env.GETSTREAM_API_SECRET;

function b64url(str) {
  return Buffer.from(str)
    .toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function createStreamToken(userId) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ user_id: userId }));
  const sig = crypto
    .createHmac('sha256', STREAM_API_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  return `${header}.${payload}.${sig}`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  if (!STREAM_API_KEY || !STREAM_API_SECRET) {
    return { statusCode: 500, body: JSON.stringify({ error: 'GETSTREAM_API_KEY ou GETSTREAM_API_SECRET manquant' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  const { userId } = body;
  if (!userId) {
    return { statusCode: 400, body: JSON.stringify({ error: 'userId requis' }) };
  }

  try {
    const token = createStreamToken(userId);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, success: true }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
