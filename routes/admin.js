const express = require('express');
const { pool } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { sendEmail } = require('../utils/email');

const router = express.Router();

// Middleware to check if user is a site admin
const requireSiteAdmin = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const result = await pool.query('SELECT is_site_admin FROM users WHERE id = $1', [userId]);
    if (result.rows.length === 0 || !result.rows[0].is_site_admin) {
      return res.status(403).json({ error: 'Access denied: Site Admin only.' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error checking admin status.' });
  }
};

// ── COMPLAINTS ──────────────────────────────────────────────────────────────

router.get('/audit-logs', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT l.*, u.name AS admin_name
      FROM admin_audit_logs l LEFT JOIN users u ON u.id = l.admin_id
      ORDER BY l.created_at DESC LIMIT 500
    `);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ error: 'Server error fetching audit logs.' }); }
});

router.get('/alerts', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const [appeals, complaints] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM warning_appeals WHERE status = 'pending'"),
      pool.query("SELECT COUNT(*)::int AS count FROM complaints WHERE status = 'open'")
    ]);
    res.json({ pendingAppeals: appeals.rows[0].count, openComplaints: complaints.rows[0].count });
  } catch (err) { res.status(500).json({ error: 'Server error fetching admin alerts.' }); }
});

router.get('/warning-appeals', authenticateToken, requireSiteAdmin, async (req, res) => {
  const result = await pool.query(`SELECT a.*, w.category, w.message AS warning_message, u.name AS user_name, u.email FROM warning_appeals a JOIN user_warnings w ON w.id = a.warning_id JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC`);
  res.json(result.rows);
});

router.put('/warning-appeals/:id', authenticateToken, requireSiteAdmin, async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  const response = String(req.body.response || '').trim();
  if (!['approved', 'denied'].includes(status)) return res.status(400).json({ error: 'Status must be approved or denied.' });
  const result = await pool.query('UPDATE warning_appeals SET status = $1, admin_response = $2, reviewed_by = $3, reviewed_at = CURRENT_TIMESTAMP WHERE id = $4 AND status = $5 RETURNING *', [status, response, req.user.id, req.params.id, 'pending']);
  if (!result.rows.length) return res.status(404).json({ error: 'Pending appeal not found.' });
  res.json({ message: 'Appeal reviewed.', appeal: result.rows[0] });
});

// Get all complaints
router.get('/complaints', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT c.*, b.borrow_id as borrow_ref, i.name as actual_item_name,
             comp.name as complainant_name, acc.name as accused_name
      FROM complaints c
      JOIN borrows b ON c.borrow_id = b.id
      JOIN items i ON b.item_id = i.id
      JOIN users comp ON c.complainant_id = comp.id
      JOIN users acc ON c.accused_id = acc.id
      ORDER BY c.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching admin complaints:', err);
    res.status(500).json({ error: 'Server error fetching complaints' });
  }
});

// Update complaint status
router.put('/complaints/:id/status', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    await pool.query('UPDATE complaints SET status = $1 WHERE id = $2', [status, id]);
    res.json({ message: 'Complaint status updated successfully.' });
  } catch (err) {
    console.error('Error updating complaint status:', err);
    res.status(500).json({ error: 'Server error updating complaint' });
  }
});

// ── USERS ───────────────────────────────────────────────────────────────────

// Get all users with their item count and communities
router.get('/users', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        u.id, u.name, u.email, u.username, u.city, u.state, u.country,
        u.is_verified, u.is_site_admin, u.plan_type, u.created_at, u.last_login,
        COUNT(DISTINCT i.id) AS item_count,
        COUNT(DISTINCT cm.community_id) AS community_count
      FROM users u
      LEFT JOIN items i ON i.owner_id = u.id
      LEFT JOIN community_members cm ON cm.user_id = u.id
      GROUP BY u.id
      ORDER BY u.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching admin users:', err);
    res.status(500).json({ error: 'Server error fetching users' });
  }
});

// Get a single user's full profile: items + communities
router.get('/users/:id/details', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const [userRes, itemsRes, communitiesRes, borrowedRes, warningsRes] = await Promise.all([
      pool.query('SELECT id, name, email, username, city, state, country, is_verified, is_site_admin, plan_type, created_at, last_login FROM users WHERE id = $1', [id]),
      pool.query('SELECT id, name, status, price_per_day, brand, condition, created_at FROM items WHERE owner_id = $1 ORDER BY created_at DESC', [id]),
      pool.query(`
        SELECT c.id, c.name, c.description, c.is_private, cm.joined_at
        FROM communities c
        JOIN community_members cm ON cm.community_id = c.id
        WHERE cm.user_id = $1
        ORDER BY cm.joined_at DESC
      `, [id]),
      pool.query(`
        SELECT i.id, i.name, b.status as borrow_status, b.issue_date, b.due_date
        FROM borrows b
        JOIN items i ON b.item_id = i.id
        WHERE b.borrower_id = $1
        ORDER BY b.created_at DESC
      `, [id]),
      pool.query(`
        SELECT w.*, u.name as admin_name
        FROM user_warnings w
        LEFT JOIN users u ON w.admin_id = u.id
        WHERE w.user_id = $1
        ORDER BY w.created_at DESC
      `, [id])
    ]);

    if (userRes.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    res.json({
      user: userRes.rows[0],
      items: itemsRes.rows,
      communities: communitiesRes.rows,
      borrowed: borrowedRes.rows,
      warnings: warningsRes.rows
    });
  } catch (err) {
    console.error('Error fetching user details:', err);
    res.status(500).json({ error: 'Server error fetching user details' });
  }
});

router.post('/users/:id/warn', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.id;
  const { category, message } = req.body;

  if (Number(id) === Number(adminId)) {
    return res.status(400).json({ error: 'You cannot issue a warning against yourself.' });
  }

  if (!category || !message) {
    return res.status(400).json({ error: 'Category and message are required.' });
  }

  const validCategories = ['Terms of Service', 'Inappropriate Content', 'Spam', 'Harassment', 'Other'];
  if (!validCategories.includes(category)) {
    return res.status(400).json({ error: 'Invalid warning category.' });
  }

  try {
    const result = await pool.query(`
      INSERT INTO user_warnings (user_id, admin_id, category, message)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [id, adminId, category, message]);
    await pool.query('INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details) VALUES ($1, $2, $3, $4, $5)', [adminId, 'warning_issued', 'user', id, JSON.stringify({ category, message })]);
    res.status(201).json({ message: 'Warning saved.', warning: result.rows[0] });
  } catch (err) {
    console.error('Error warning user:', err);
    res.status(500).json({ error: 'Server error saving warning.' });
  }
});

// Owner-account controls: change plan and grant extra item listings.
router.post('/users/:id/account-benefit', authenticateToken, requireSiteAdmin, async (req, res) => {
  const userId = Number(req.params.id);
  const { planType, extraListings = 0 } = req.body;
  const validPlans = ['Free', 'Pro', 'Premium'];
  const credits = Number(extraListings);
  if (!Number.isInteger(userId) || (planType !== undefined && !validPlans.includes(planType)) || !Number.isInteger(credits) || credits < 0) {
    return res.status(400).json({ error: 'Provide a valid plan and a non-negative integer extraListings value.' });
  }
  try {
    const userResult = await pool.query('SELECT id, name, email, plan_type, extra_listing_quota FROM users WHERE id = $1', [userId]);
    if (!userResult.rows.length) return res.status(404).json({ error: 'User not found.' });
    const user = userResult.rows[0];
    const updates = [];
    const values = [];
    if (planType !== undefined) { values.push(planType); updates.push(`plan_type = $${values.length}`); }
    if (credits > 0) { values.push(credits); updates.push(`extra_listing_quota = COALESCE(extra_listing_quota, 0) + $${values.length}`); }
    if (!updates.length) return res.status(400).json({ error: 'No account benefit was requested.' });
    values.push(userId);
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
    const parts = [];
    if (planType !== undefined) parts.push(`your plan was upgraded to ${planType}`);
    if (credits > 0) parts.push(`${credits} extra item listing${credits === 1 ? '' : 's'} awarded`);
    const message = `Account update: ${parts.join(' and ')} by a site administrator.`;
    await pool.query("INSERT INTO notifications (user_id, message, category, type) VALUES ($1, $2, $3, $3)", [userId, message, 'account_benefit']);
    try { await sendEmail(user.email, 'LetsShare account update', message, `<p>${message}</p>`); } catch (emailErr) { console.error('Account benefit email error:', emailErr); }
    res.json({ message, planType: planType ?? user.plan_type, extraListingQuota: Number(user.extra_listing_quota || 0) + credits });
  } catch (err) {
    console.error('Error applying account benefit:', err);
    res.status(500).json({ error: 'Server error applying account benefit.' });
  }
});

// Delete a user (cascades to their items, borrows, etc.)
router.delete('/warnings/:id', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query('UPDATE user_warnings SET recalled_at = CURRENT_TIMESTAMP WHERE id = $1 AND recalled_at IS NULL RETURNING id', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Warning not found or already recalled.' });
    await pool.query('INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id) VALUES ($1, $2, $3, $4)', [req.user.id, 'warning_recalled', 'warning', req.params.id]);
    res.json({ message: 'Warning recalled.' });
  } catch (err) { res.status(500).json({ error: 'Server error recalling warning.' }); }
});

router.delete('/users/:id', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    // Prevent deleting self
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own admin account.' });
    }
    await pool.query('DELETE FROM users WHERE id = $1', [id]);
    res.json({ message: 'User deleted successfully.' });
  } catch (err) {
    console.error('Error deleting user:', err);
    res.status(500).json({ error: 'Server error deleting user' });
  }
});

// ── ITEMS ───────────────────────────────────────────────────────────────────

// Get all items
router.get('/items', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT i.id, i.name, i.status, i.price_per_day, i.brand, i.condition, i.created_at,
             u.name AS owner_name, u.email AS owner_email, u.id AS owner_id
      FROM items i
      JOIN users u ON i.owner_id = u.id
      ORDER BY i.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching admin items:', err);
    res.status(500).json({ error: 'Server error fetching items' });
  }
});

// Delete an item
router.delete('/items/:id', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM items WHERE id = $1', [id]);
    res.json({ message: 'Item deleted successfully.' });
  } catch (err) {
    console.error('Error deleting item:', err);
    res.status(500).json({ error: 'Server error deleting item' });
  }
});

// ── COMMUNITIES ─────────────────────────────────────────────────────────────

// Get all communities with member count
router.get('/communities', authenticateToken, requireSiteAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        c.id, c.name, c.description, c.is_private, c.max_limit, c.chat_enabled,
        c.city, c.state, c.country, c.created_at,
        u.name AS admin_name, u.email AS admin_email,
        COUNT(cm.user_id) AS member_count
      FROM communities c
      LEFT JOIN users u ON c.admin_id = u.id
      LEFT JOIN community_members cm ON cm.community_id = c.id
      GROUP BY c.id, u.name, u.email
      ORDER BY c.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching admin communities:', err);
    res.status(500).json({ error: 'Server error fetching communities' });
  }
});

// Delete a community
router.delete('/communities/:id', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM communities WHERE id = $1', [id]);
    res.json({ message: 'Community deleted successfully.' });
  } catch (err) {
    console.error('Error deleting community:', err);
    res.status(500).json({ error: 'Server error deleting community' });
  }
});

// Remove a member from a community
router.delete('/communities/:communityId/members/:userId', authenticateToken, requireSiteAdmin, async (req, res) => {
  const { communityId, userId } = req.params;
  try {
    await pool.query('DELETE FROM community_members WHERE community_id = $1 AND user_id = $2', [communityId, userId]);
    res.json({ message: 'Member removed from community.' });
  } catch (err) {
    console.error('Error removing member:', err);
    res.status(500).json({ error: 'Server error removing member' });
  }
});

module.exports = router;
