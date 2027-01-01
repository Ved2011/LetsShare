const { pool } = require('../db');

// Admins bypass locality restrictions. Other users must share country, state,
// city, and locality with the requested resource.
const requireSameArea = (table, idParam = 'id', ownerColumn = null) => async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  try {
    const result = await pool.query(`
      SELECT target.id, admin.is_site_admin AS viewer_is_admin,
             (target.country IS NOT DISTINCT FROM viewer.country AND
              target.state IS NOT DISTINCT FROM viewer.state AND
              target.city IS NOT DISTINCT FROM viewer.city AND
              target.locality IS NOT DISTINCT FROM viewer.locality) AS same_area
      FROM ${table} target
      JOIN users viewer ON viewer.id = $2
      JOIN users admin ON admin.id = $2
      WHERE target.id = $1
    `, [req.params[idParam], req.user.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Resource not found' });
    if (!result.rows[0].viewer_is_admin && !result.rows[0].same_area) return res.status(403).json({ error: 'This resource is outside your area.' });
    next();
  } catch (err) { res.status(500).json({ error: 'Area access check failed.' }); }
};

module.exports = { requireSameArea };
