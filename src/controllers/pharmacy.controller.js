'use strict';

const pharmacyRepository = require('../repositories/pharmacy.repository');
const { findUserByFirebaseUid } = require('../repositories/user.repository');
const { createChangeEvents } = require('../services/change-events');
const { createFirebaseCommunityRelay } = require('../services/firebase-community-relay');
const { streamChanges } = require('../services/change-stream');
const {
  pharmacyIdSchema, listPharmaciesQuerySchema,
  listReviewsQuerySchema, createReviewSchema,
} = require('../validators/pharmacy.validator');
const ratingEvents = createChangeEvents({
  relay: createFirebaseCommunityRelay({
    namespace: 'pharmacy-rating-events',
    eventTypes: new Set(['rating']),
    replayLatest: true,
  }),
});

function createPharmacyController({
  repository = pharmacyRepository,
  findUser = findUserByFirebaseUid,
  events = ratingEvents,
} = {}) {
  function validate(schema, value, res, message, status = 400) {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      res.status(status).json({
        success: false, message,
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'), message: issue.message,
        })),
      });
      return null;
    }
    return parsed.data;
  }

  function unavailable(res, error) {
    if (error?.code === '23505') {
      return res.status(409).json({
        success: false, message: 'You have already reviewed this pharmacy',
      });
    }
    return res.status(503).json({
      success: false, message: 'Pharmacy service unavailable',
    });
  }

  async function list(req, res) {
    const input = validate(listPharmaciesQuerySchema, req.query, res, 'Invalid pharmacy search');
    if (!input) return;
    try {
      const pharmacies = await repository.listActivePharmacies(input);
      return res.status(200).json({ success: true, data: pharmacies });
    } catch (error) { return unavailable(res, error); }
  }

  async function getById(req, res) {
    const id = validate(pharmacyIdSchema, req.params.id, res, 'Invalid pharmacy ID');
    if (!id) return;
    try {
      const pharmacy = await repository.findActivePharmacyById(id);
      if (!pharmacy) return res.status(404).json({ success: false, message: 'Pharmacy not found' });
      return res.status(200).json({ success: true, data: pharmacy });
    } catch (error) { return unavailable(res, error); }
  }

  async function listReviews(req, res) {
    const id = validate(pharmacyIdSchema, req.params.id, res, 'Invalid pharmacy ID');
    if (!id) return;
    const input = validate(listReviewsQuerySchema, req.query, res, 'Invalid review list query');
    if (!input) return;
    try {
      const pharmacy = await repository.findActivePharmacyById(id);
      if (!pharmacy) return res.status(404).json({ success: false, message: 'Pharmacy not found' });
      const reviews = await repository.listReviewsForPharmacy(id, input);
      return res.status(200).json({ success: true, data: reviews });
    } catch (error) { return unavailable(res, error); }
  }

  async function addReview(req, res) {
    const id = validate(pharmacyIdSchema, req.params.id, res, 'Invalid pharmacy ID');
    if (!id) return;
    const input = validate(createReviewSchema, req.body, res, 'Invalid review data', 422);
    if (!input) return;
    try {
      const user = await findUser(req.auth.uid);
      if (!user) return res.status(409).json({
        success: false, message: 'Synchronize your account before reviewing pharmacies',
      });
      const review = await repository.createReview(id, user.id, input);
      if (!review) return res.status(404).json({ success: false, message: 'Pharmacy not found' });
      events.publish(id, 'rating');
      return res.status(201).json({ success: true, message: 'Review created', data: review });
    } catch (error) { return unavailable(res, error); }
  }

  async function streamRatings(req, res) {
    const id = validate(pharmacyIdSchema, req.params.id, res, 'Invalid pharmacy ID');
    if (!id) return;
    try {
      if (!await repository.findActivePharmacyById(id)) {
        return res.status(404).json({ success: false, message: 'Pharmacy not found' });
      }
      streamChanges(req, res, { events, id, eventName: 'rating-changed' });
    } catch (error) {
      if (res.headersSent) return res.end();
      return unavailable(res, error);
    }
  }

  return { list, getById, listReviews, addReview, streamRatings };
}

module.exports = { createPharmacyController };
