'use strict';

const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

module.exports = { getAccessToken: getFirebaseAdminAccessToken };
