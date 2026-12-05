'use strict';

const { query } = require('../database/query');
const defaultDb = { query };

const PHARMACY_FIELDS = `
  p.id, p.name, p.address, p.city, p.phone,
  p.latitude::text AS latitude,
  p.longitude::text AS longitude,
  p.created_at, p.updated_at,
  (SELECT COUNT(*)::int FROM public.pharmacy_reviews pr WHERE pr.pharmacy_id = p.id) AS review_count,
  (SELECT ROUND(AVG(pr.rating)::numeric, 2)::text
   FROM public.pharmacy_reviews pr WHERE pr.pharmacy_id = p.id) AS average_rating
`;

async function listActivePharmacies({ city, search, limit, offset }, db = defaultDb) {
  const result = await db.query(`
    SELECT ${PHARMACY_FIELDS}
    FROM public.pharmacies p
    WHERE p.is_active = TRUE
      AND ($1::text IS NULL OR LOWER(p.city) = LOWER($1::text))
      AND ($2::text IS NULL OR p.name ILIKE '%' || $2::text || '%'
        OR p.address ILIKE '%' || $2::text || '%')
    ORDER BY p.name ASC, p.id ASC
    LIMIT $3 OFFSET $4
  `, [city ?? null, search ?? null, limit, offset]);
  return result.rows;
}

async function findActivePharmacyById(id, db = defaultDb) {
  const result = await db.query(`
    SELECT ${PHARMACY_FIELDS}
    FROM public.pharmacies p
    WHERE p.id = $1 AND p.is_active = TRUE
    LIMIT 1
  `, [id]);
  return result.rows[0] ?? null;
}

async function listReviewsForPharmacy(id, { limit, offset }, db = defaultDb) {
  const result = await db.query(`
    SELECT r.id, r.pharmacy_id, r.rating, r.review_text,
           r.created_at, r.updated_at
    FROM public.pharmacy_reviews r
    JOIN public.pharmacies p ON p.id = r.pharmacy_id
    WHERE r.pharmacy_id = $1 AND p.is_active = TRUE
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT $2 OFFSET $3
  `, [id, limit, offset]);
  return result.rows;
}

async function createReview(pharmacyId, userId, data, db = defaultDb) {
  const result = await db.query(`
    INSERT INTO public.pharmacy_reviews AS r
      (pharmacy_id, user_id, rating, review_text)
    SELECT p.id, $2, $3, $4
    FROM public.pharmacies p
    WHERE p.id = $1 AND p.is_active = TRUE
    RETURNING r.id, r.pharmacy_id, r.rating, r.review_text,
              r.created_at, r.updated_at
  `, [pharmacyId, userId, data.rating, data.review_text ?? null]);
  return result.rows[0] ?? null;
}

module.exports = {
  listActivePharmacies, findActivePharmacyById,
  listReviewsForPharmacy, createReview,
};
