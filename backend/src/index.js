require('dotenv').config();
const { execSync } = require('child_process');
const express = require('express');
const cors = require('cors');
const parameters = require('../config/parameters');
const authRoutes = require('./routes/auth');
const fileRoutes = require('./routes/files');
const shareRoutes = require('./routes/share');
const tenantRoutes = require('./routes/tenants');

const app = express();

// Resolve the current git commit SHA once at startup so /health matches the repo
function resolveCommitHash() {
  const envCommit =
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA;

  if (envCommit && envCommit.trim()) {
    return envCommit.trim().slice(0, 7);
  }

  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'local-dev';
  }
}

const COMMIT_HASH = resolveCommitHash();

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (curl, evaluator health check) or whitelisted frontends
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
  })
);

app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/s', shareRoutes);

// Mandatory health check endpoint (Page 2 deployment rules)
app.get('/health', (_req, res) => {
  res.json({
    roll_no: process.env.ROLL_NO || 'SET_ROLL_NO_IN_ENV',
    problem: parameters.PROBLEM_NUMBER,
    commit: COMMIT_HASH,
  });
});

app.get('/', (_req, res) => {
  res.json({
    service: parameters.PROJECT_NAME,
    problem: parameters.PROBLEM_NUMBER,
    status: 'running',
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`${parameters.PROJECT_NAME} backend listening on port ${PORT}`);
});
