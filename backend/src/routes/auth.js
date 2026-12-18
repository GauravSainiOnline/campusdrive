const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { supabase } = require('../supabase');
const { signAuthToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function formatAuthResponse(user, tenant, token) {
  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenant_id,
    },
    tenant: {
      id: tenant.id,
      name: tenant.name,
      inviteCode: user.role === 'owner' ? tenant.invite_code : undefined,
    },
  };
}

/**
 * POST /api/auth/register-tenant
 * Creates a new tenant (club/department) and registers the creator as its owner.
 */
router.post('/register-tenant', async (req, res) => {
  try {
    const tenantName = (req.body.tenantName || '').trim();
    const name = (req.body.name || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    if (!tenantName || !name || !email || password.length < 6) {
      return res.status(400).json({
        error: 'Tenant name, your name, email, and a password (min 6 chars) are required.',
      });
    }

    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const inviteCode = generateInviteCode();
    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .insert({ name: tenantName, invite_code: inviteCode })
      .select()
      .single();

    if (tenantErr) {
      return res.status(500).json({ error: 'Failed to create tenant: ' + tenantErr.message });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { data: user, error: userErr } = await supabase
      .from('users')
      .insert({
        tenant_id: tenant.id,
        name,
        email,
        password_hash: passwordHash,
        role: 'owner',
      })
      .select()
      .single();

    if (userErr) {
      // Roll back orphan tenant if user creation fails
      await supabase.from('tenants').delete().eq('id', tenant.id);
      return res.status(500).json({ error: 'Failed to create owner user: ' + userErr.message });
    }

    const token = signAuthToken(user);
    return res.status(201).json(formatAuthResponse(user, tenant, token));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/join-tenant
 * Joins an existing tenant using its invite code as a member.
 */
router.post('/join-tenant', async (req, res) => {
  try {
    const inviteCode = (req.body.inviteCode || '').trim().toUpperCase();
    const name = (req.body.name || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    if (!inviteCode || !name || !email || password.length < 6) {
      return res.status(400).json({
        error: 'Invite code, name, email, and a password (min 6 chars) are required.',
      });
    }

    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('*')
      .eq('invite_code', inviteCode)
      .maybeSingle();

    if (tenantErr || !tenant) {
      return res.status(404).json({ error: 'Invalid invite code. No matching tenant found.' });
    }

    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { data: user, error: userErr } = await supabase
      .from('users')
      .insert({
        tenant_id: tenant.id,
        name,
        email,
        password_hash: passwordHash,
        role: 'member',
      })
      .select()
      .single();

    if (userErr) {
      return res.status(500).json({ error: 'Failed to join tenant: ' + userErr.message });
    }

    const token = signAuthToken(user);
    return res.status(201).json(formatAuthResponse(user, tenant, token));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/login
 * Authenticates an existing owner or member.
 */
router.post('/login', async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .maybeSingle();

    if (userErr || !user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('*')
      .eq('id', user.tenant_id)
      .single();

    if (tenantErr || !tenant) {
      return res.status(500).json({ error: 'Tenant record missing for this user.' });
    }

    const token = signAuthToken(user);
    return res.json(formatAuthResponse(user, tenant, token));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/auth/me
 * Returns current authenticated user and tenant details.
 */
router.get('/me', requireAuth, async (req, res) => {
  try {
    const { data: user } = await supabase
      .from('users')
      .select('id, name, email, role, tenant_id')
      .eq('id', req.user.id)
      .single();

    const { data: tenant } = await supabase
      .from('tenants')
      .select('id, name, invite_code')
      .eq('id', req.user.tenantId)
      .single();

    if (!user || !tenant) {
      return res.status(404).json({ error: 'Account no longer exists.' });
    }

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenant_id,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        inviteCode: user.role === 'owner' ? tenant.invite_code : undefined,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
