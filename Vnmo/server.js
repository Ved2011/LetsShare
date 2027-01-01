require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool, createTables } = require('./db');
const authRoutes = require('./routes/auth');
const itemRoutes = require('./routes/items');
const borrowRoutes = require('./routes/borrows');
const userRoutes = require('./routes/users');
const returnRoutes = require('./routes/returns');
const complaintRoutes = require('./routes/complaints');
const statsRoutes = require('./routes/stats');
const communitiesRoutes = require('./routes/communities');
const adminRoutes = require('./routes/admin');
const useragent = require('express-useragent');

const app = express();
const PORT = process.env.PORT || 4000;

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
const requestBuckets = new Map();
app.use('/api', (req, res, next) => {
  const key = req.ip; const now = Date.now();
  const bucket = requestBuckets.get(key) || { started: now, count: 0 };
  if (now - bucket.started >= 60000) { bucket.started = now; bucket.count = 0; }
  bucket.count += 1; requestBuckets.set(key, bucket);
  if (bucket.count > 300) return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
  next();
});

app.use((req, res, next) => {
  const originalSend = res.send;
  res.send = function (body) {
    const acceptsGzip = /gzip/.test(req.headers['accept-encoding'] || '');
    const isText = typeof body === 'string' || Buffer.isBuffer(body);
    if (acceptsGzip && isText && !res.getHeader('Content-Encoding')) {
      const compressed = require('zlib').gzipSync(body);
      res.set('Content-Encoding', 'gzip');
      res.set('Vary', 'Accept-Encoding');
      res.set('Content-Length', compressed.length);
      return originalSend.call(this, compressed);
    }
    return originalSend.call(this, body);
  };
  next();
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(useragent.express());

// Content Security Policy — allow Google reCAPTCHA + self resources
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://www.google.com https://www.gstatic.com",
      "frame-src 'self' https://www.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "connect-src 'self' https://www.google.com",
    ].join('; ')
  );
  next();
});

// Ensure all /api/* routes return JSON (prevents CORB on error responses)
app.use('/api', (req, res, next) => {
  res.setHeader('Content-Type', 'application/json');
  next();
});

// Request Logging
app.use((req, res, next) => {
  console.log('--- Incoming Request ---');
  console.log('Method:', req.method);
  console.log('Path:', req.path);
  console.log('Headers:', req.headers.authorization ? 'Bearer [hidden]' : 'None');
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/borrows', borrowRoutes);
app.use('/api/users', userRoutes);
app.use('/api/returns', returnRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/communities', communitiesRoutes);
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/admin', adminRoutes);

// Static File Routing
const staticOptions = { index: 'welcome.html', setHeaders: (res, filePath) => {
  if (/\.(?:css|js|png|jpe?g|gif|svg|webp|avif|woff2?)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=86400');
} };
const publicStatic = express.static('public', staticOptions);
const mobileStatic = express.static('public_mobile', staticOptions);

app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
        return next();
    }
    if (req.useragent.isMobile || (req.hostname && req.hostname.startsWith('mobile.'))) {
        mobileStatic(req, res, next);
    } else {
        publicStatic(req, res, next);
    }
});

// Root route
app.get('/', (req, res) => {
  if (req.useragent.isMobile || (req.hostname && req.hostname.startsWith('mobile.'))) {
      res.sendFile(__dirname + '/public_mobile/welcome.html');
  } else {
      res.sendFile(__dirname + '/public/welcome.html');
  }
});

// Test route
app.get('/test', async (req, res) => {
  try {
    const result = await pool.query('SELECT 1');
    res.json({ message: 'Server and DB are working', db: result.rows });
  } catch (err) {
    console.error('DB test error:', err);
    res.status(500).json({ error: 'DB error' });
  }
});

// 404 handler for unmatched API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// --- SINGLE INITIALIZATION BLOCK ---
console.log('Initializing Database...');

createTables()
  .then(() => {
    console.log('Database Initialized.');
    // Start server ONLY after DB is ready
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server is LIVE on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error('Database Initialization Failed:', err);
    // Exit so you can fix the tunnel/config
    process.exit(1); 
  });
