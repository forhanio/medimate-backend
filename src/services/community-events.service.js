'use strict';

const { createFirebaseCommunityRelay } = require('./firebase-community-relay');
const { createChangeEvents } = require('./change-events');

module.exports = createChangeEvents({ relay: createFirebaseCommunityRelay() });
