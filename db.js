const { Pool } = require('pg');
require('dotenv').config();

const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
};

// If running on GCP Cloud Run, use the Unix socket
if (process.env.INSTANCE_CONNECTION_NAME) {
  dbConfig.host = `/cloudsql/${process.env.INSTANCE_CONNECTION_NAME}`;
} else {
  dbConfig.host = process.env.DB_HOST;
  dbConfig.port = process.env.DB_PORT;
}

const pool = new Pool(dbConfig);

const createTables = async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT,
        phone TEXT,
        dob DATE,
        address TEXT,
        plan_type TEXT DEFAULT 'Free',
        plan_expiry TIMESTAMP,
        borrows_this_month INTEGER DEFAULT 0,
        last_borrow_reset TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        wallet_balance DECIMAL DEFAULT 0,
        upi_id TEXT,
        city TEXT,
        state TEXT,
        locality TEXT,
        country TEXT,
        verification_code TEXT,
        is_verified BOOLEAN DEFAULT false,
        username TEXT UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS items (
        id SERIAL PRIMARY KEY,
        owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        owner_name TEXT,
        name TEXT NOT NULL,
        price_per_day DECIMAL DEFAULT 0,
        status TEXT DEFAULT 'available',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS item_details (
        id SERIAL PRIMARY KEY,
        item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
        brand TEXT,
        category TEXT,
        age TEXT,
        condition TEXT DEFAULT 'available',
        description TEXT,
        image BYTEA,
        UNIQUE(item_id)
      );

      CREATE TABLE IF NOT EXISTS borrows (
        id SERIAL PRIMARY KEY,
        borrow_id VARCHAR(20) UNIQUE,
        item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
        borrower_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        borrower_name TEXT,
        borrower_email TEXT,
        issue_date DATE,
        due_date DATE,
        duration_days INTEGER,
        status TEXT DEFAULT 'requested',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS follows (
        id SERIAL PRIMARY KEY,
        follower_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        followed_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(follower_id, followed_user_id)
      );

      CREATE TABLE IF NOT EXISTS returns (
        id SERIAL PRIMARY KEY,
        borrow_id INTEGER REFERENCES borrows(id) ON DELETE CASCADE,
        item_name TEXT,
        owner_email TEXT,
        borrower_email TEXT,
        condition TEXT,
        notes TEXT,
        return_date DATE,
        returned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS complaints (
        id SERIAL PRIMARY KEY,
        borrow_id INTEGER REFERENCES borrows(id) ON DELETE CASCADE,
        complainant_id INTEGER REFERENCES users(id),
        accused_id INTEGER REFERENCES users(id),
        item_name TEXT,
        borrower_name TEXT,
        issue_type TEXT NOT NULL,
        severity TEXT,
        description TEXT,
        before_image BYTEA,
        after_image BYTEA,
        status TEXT DEFAULT 'open',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        amount DECIMAL NOT NULL,
        type TEXT NOT NULL, -- 'credit', 'debit'
        category TEXT NOT NULL, -- 'borrow_fee', 'subscription', 'earning', 'withdrawal', 'platform_fee'
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS communities (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT,
        description TEXT,
        max_limit INTEGER DEFAULT 100,
        is_private BOOLEAN DEFAULT false,
        chat_enabled BOOLEAN DEFAULT false,
        admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS community_members (
        id SERIAL PRIMARY KEY,
        community_id INTEGER REFERENCES communities(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(community_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS community_invites (
        id SERIAL PRIMARY KEY,
        community_id INTEGER REFERENCES communities(id) ON DELETE CASCADE,
        inviter_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        invitee_email TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS community_messages (
        id SERIAL PRIMARY KEY,
        community_id INTEGER REFERENCES communities(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        parent_id INTEGER REFERENCES community_messages(id) ON DELETE SET NULL,
        media BYTEA,
        media_type TEXT,
        is_pinned BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS community_message_reactions (
        id SERIAL PRIMARY KEY,
        message_id INTEGER REFERENCES community_messages(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        reaction TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(message_id, user_id, reaction)
      );

      CREATE TABLE IF NOT EXISTS direct_chat_invites (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        receiver_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(sender_id, receiver_id)
      );

      CREATE TABLE IF NOT EXISTS direct_messages (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        receiver_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        is_read BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS warnings (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        message TEXT NOT NULL,
        reason TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        category TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS account_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        action_type TEXT NOT NULL,
        prev_value TEXT,
        new_value TEXT,
        actor TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS blacklisted_emails (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        reason TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS password TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS dob DATE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_picture BYTEA;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP;

      CREATE TABLE IF NOT EXISTS user_devices (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        device_id TEXT NOT NULL,
        last_used TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, device_id)
      );
      CREATE TABLE IF NOT EXISTS user_warnings (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id SERIAL PRIMARY KEY,
        admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER,
        details JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS recalled_at TIMESTAMP;
      CREATE TABLE IF NOT EXISTS warning_appeals (
        id SERIAL PRIMARY KEY,
        warning_id INTEGER REFERENCES user_warnings(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        admin_response TEXT,
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_code TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires TIMESTAMP;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS image BYTEA;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'available';
      ALTER TABLE items ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS owner_name TEXT;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS price_per_day DECIMAL DEFAULT 0;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS brand TEXT;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS age TEXT;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS condition TEXT DEFAULT 'available';
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS borrow_id VARCHAR(20) UNIQUE;
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS borrower_name TEXT;
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS borrower_email TEXT;
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS issue_date DATE;
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS due_date DATE;
      ALTER TABLE borrows ADD COLUMN IF NOT EXISTS duration_days INTEGER;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS condition TEXT;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS item_name TEXT;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS owner_email TEXT;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS borrower_email TEXT;
      ALTER TABLE returns ADD COLUMN IF NOT EXISTS return_date DATE;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS issue_type TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS severity TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS item_name TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS borrower_name TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS before_image BYTEA;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS after_image BYTEA;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'open';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS wallet_balance DECIMAL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS upi_id TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_type TEXT DEFAULT 'Free';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS borrows_this_month INTEGER DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_borrow_reset TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS city TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS state TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS locality TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS country TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_code TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_site_admin BOOLEAN DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
      ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES community_messages(id) ON DELETE SET NULL;
      ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS media BYTEA;
      ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS media_type TEXT;
      ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS extra_listing_quota INTEGER DEFAULT 0;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type TEXT;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS related_id INTEGER;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
    `);

    console.log('Tables created successfully');
  } catch (err) {
    console.error('Error creating tables:', err);
  } finally {
    client.release();
  }
};

module.exports = { pool, createTables };
