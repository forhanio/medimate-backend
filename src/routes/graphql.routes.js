'use strict';

const express = require('express');
const {
  buildSchema, execute, parse, validate, specifiedRules, NoSchemaIntrospectionCustomRule,
} = require('graphql');
const { requireAuth } = require('../middleware/auth.middleware');
const { findUserByFirebaseUid } = require('../repositories/user.repository');
const { listPatientsByUserId } = require('../repositories/patient.repository');

const schema = buildSchema(`
  type Viewer { uid: ID!, emailVerified: Boolean! }
  type Patient { id: ID!, displayName: String!, relationship: String! }
  type Query { viewer: Viewer!, patients: [Patient!]! }
`);

function createGraphqlRouter({
  authorize = requireAuth,
  findUser = findUserByFirebaseUid,
  listPatients = listPatientsByUserId,
} = {}) {
  const router = express.Router();
  router.post('/', authorize, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { query, operationName } = req.body ?? {};
    if (typeof query !== 'string' || query.length > 5000 ||
        (operationName != null && typeof operationName !== 'string')) {
      return res.status(400).json({ errors: [{ message: 'Invalid GraphQL request' }] });
    }

    let document;
    try {
      document = parse(query, { maxTokens: 400 });
    } catch {
      return res.status(400).json({ errors: [{ message: 'Invalid GraphQL document' }] });
    }
    const errors = validate(schema, document, [...specifiedRules, NoSchemaIntrospectionCustomRule]);
    if (errors.length) return res.status(400).json({ errors });

    const { uid, emailVerified } = req.auth;
    let ownedPatients;
    const result = await execute({
      schema,
      document,
      operationName,
      rootValue: {
        viewer: { uid, emailVerified },
        patients() {
          ownedPatients ??= (async () => {
            const owner = await findUser(uid);
            if (!owner) return [];
            const rows = await listPatients(owner.id);
            return rows.map(({ id, display_name, relationship }) => ({
              id, displayName: display_name, relationship,
            }));
          })();
          return ownedPatients;
        },
      },
    });
    if (result.errors) {
      return res.status(result.errors.some(error => error.originalError) ? 503 : 400)
        .json({ errors: [{ message: 'Unable to complete GraphQL request' }] });
    }
    return res.json(result);
  });
  return router;
}

module.exports = { createGraphqlRouter };
