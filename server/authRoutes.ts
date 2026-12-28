import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  getSessionTokenFromReq,
  setSessionCookie,
  clearKeyCookie,
  BUFFER_COOKIE_NAME,
  GEMINI_COOKIE_NAME,
} from './cookies.js';
import { encryptSecret, maskSecret, verifyPassword } from './crypto.js';
import { redactSecrets } from './cookies.js';
import { fetchBufferBootstrap } from './bufferService.js';
import {
  consumePasswordResetToken,
  countAdmins,
  createPasswordResetToken,
  createSession,
  createUser,
  deleteOrgScheduledPost,
  deleteUserWallpaper,
  getOrgChannels,
  getOrgScheduledPostById,
  getOrgScheduledPosts,
  getUserByEmail,
  getUserById,
  getUserCredentials,
  getUserPreferences,
  getUserWallpaper,
  getUserWithPasswordById,
  initDatabase,
  listUserSessions,
  markWelcomeSeen,
  recordAuditLog,
  removeOrgChannel,
  replaceOrgChannels,
  resolveSession,
  revokeAllUserSessions,
  revokeSessionById,
  saveUserPreferences,
  saveUserWallpaper,
  setUserBufferToken,
  updateLastLogin,
  updateUserOnboarding,
  updateUserPassword,
  updateUserProfile,
  getDb,
  upsertOrgScheduledPost,
  type DbUser,
} from './db.js';
import {
  ensurePersonalOrganization,
  getUserOrgMembership,
  hasMinOrgRole,
  resolveActiveOrganization,
} from './organizationRoutes.js';

const WALLPAPER_MAX_BYTES = 1024 * 1024; // Strict 1 MB Turso BLOB comfort cap

const wallpaperUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: WALLPAPER_MAX_BYTES },
});

function detectImageMimeFromMagicBytes(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (!buf || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: DbUser;
      authSessionId?: string;
    }
  }
}

export function getClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.ip || 'unknown';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

async function sendResetEmailIfConfigured(email: string, resetUrl: string): Promise<boolean> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const mailFrom = (process.env.MAIL_FROM || 'AutoBuffer Studio <onboarding@resend.dev>').trim();
  if (!resendKey) return false;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [email],
        subject: 'Reset your AutoBuffer Video Studio password',
        text: `You requested a password reset for AutoBuffer Video Studio.\n\nOpen this link within 30 minutes to set a new password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function attachAuthContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const rawToken = getSessionTokenFromReq(req);
    if (!rawToken) return next();

    const resolved = await resolveSession(rawToken);
    if (resolved) {
      req.authUser = resolved.user;
      req.authSessionId = resolved.sessionId;
    }
  } catch (err) {
    console.error('[AutoBuffer Auth] Session resolution failed:', err);
  }
  return next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.authUser || !req.authSessionId) {
    return res.status(401).json({
      success: false,
      errorCode: 'UNAUTHENTICATED',
      error: 'Please sign in to continue.',
    });
  }
  if (req.authUser.status === 'suspended') {
    return res.status(403).json({
      success: false,
      errorCode: 'ACCOUNT_SUSPENDED',
      error: 'This account has been suspended. Contact an administrator.',
    });
  }
  return next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      errorCode: 'UNAUTHENTICATED',
      error: 'Authentication required.',
    });
  }
  if (req.authUser.status === 'suspended') {
    return res.status(403).json({
      success: false,
      errorCode: 'ACCOUNT_SUSPENDED',
      error: 'This account is suspended.',
    });
  }
  if (req.authUser.role !== 'admin') {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'Administrator privileges required.',
    });
  }
  return next();
}

async function listOrganizationsForSnapshot(userId: string) {
  try {
    const db = getDb();
    const res = await db.execute({
      sql: `SELECT o.id, o.name, o.slug, o.description, o.logo_url, o.logo_blob IS NOT NULL AS has_blob,
                   o.created_at, o.updated_at, m.role,
                   (SELECT COUNT(*) FROM organization_members m2 WHERE m2.organization_id = o.id) AS member_count
            FROM organization_members m
            JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = ?
            ORDER BY m.joined_at ASC`,
      args: [userId],
    });
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      description: String(r.description || ''),
      logoUrl: Boolean(r.has_blob)
        ? `/api/organizations/${encodeURIComponent(String(r.id))}/logo`
        : String(r.logo_url || ''),
      role: String(r.role) as 'owner' | 'admin' | 'editor' | 'viewer',
      memberCount: Number(r.member_count || 1),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    }));
  } catch {
    return [];
  }
}

async function buildAccountSnapshot(user: DbUser) {
  const activeOrg = await resolveActiveOrganization(user);
  const [preferences, creds, channels, scheduledPosts, organizations] = await Promise.all([
    getUserPreferences(user.id),
    getUserCredentials(user.id),
    getOrgChannels(activeOrg.id),
    getOrgScheduledPosts(activeOrg.id),
    listOrganizationsForSnapshot(user.id),
  ]);

  return {
    user: {
      ...user,
      activeOrgId: activeOrg.id,
    },
    preferences,
    keyStatus: {
      hasBufferKey: Boolean(creds.bufferToken),
      hasGeminiKey: Boolean(creds.geminiKey),
      hasOpenaiKey: Boolean(creds.openaiKey),
      hasDeepseekKey: Boolean(creds.deepseekKey),
      bufferKeyMask: creds.bufferToken ? maskSecret(creds.bufferToken) : null,
      geminiKeyMask: creds.geminiKey ? maskSecret(creds.geminiKey) : null,
      openaiKeyMask: creds.openaiKey ? maskSecret(creds.openaiKey) : null,
      deepseekKeyMask: creds.deepseekKey ? maskSecret(creds.deepseekKey) : null,
    },
    channels,
    scheduledPosts,
    organizations,
    activeOrgId: activeOrg.id,
    activeOrgRole: activeOrg.role,
  };
}

export function registerAuthRoutes(app: Express) {
  // Check whether first-admin bootstrap is still available (only when 0 admins exist & env admin not set)
  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    try {
      await initDatabase();
      const adminCount = await countAdmins();
      const envAdminConfigured = Boolean((process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim());
      return res.json({
        success: true,
        needsAdminBootstrap: adminCount === 0 && !envAdminConfigured,
        hasAdmin: adminCount > 0,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Database initialization failed.' });
    }
  });

  // One-time first administrator setup (atomically locked as soon as an admin exists)
  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    try {
      await initDatabase();
      const envAdminConfigured = Boolean((process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim());
      if (envAdminConfigured) {
        return res.status(403).json({
          success: false,
          error: 'Administrator bootstrap is managed via server environment variables.',
        });
      }

      const adminCount = await countAdmins();
      if (adminCount > 0) {
        return res.status(403).json({
          success: false,
          error: 'An administrator already exists.',
        });
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const displayName = String(req.body?.displayName || '').trim() || 'Administrator';
      const password = String(req.body?.password || '');

      if (!isValidEmail(email)) {
        return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
      }
      if (password.length < 8) {
        return res.status(400).json({
          success: false,
          error: 'Password must be at least 8 characters.',
        });
      }

      const existing = await getUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'An account with that email already exists.',
        });
      }

      const user = await createUser({
        email,
        displayName,
        companyName: String(req.body?.companyName || '').trim() || 'AutoBuffer',
        password,
        role: 'admin',
        onboardingCompleted: true,
        onboardingStep: 5,
      });

      await ensurePersonalOrganization(user.id, user.companyName || 'AutoBuffer');

      const session = await createSession({
        userId: user.id,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.rawToken);

      await recordAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'admin.bootstrap_claimed',
        targetUserId: user.id,
        targetEmail: user.email,
        ipAddress: getClientIp(req),
      });

      const snapshot = await buildAccountSnapshot(user);
      return res.status(201).json({
        success: true,
        isNewUser: true,
        ...snapshot,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Could not complete administrator setup.',
      });
    }
  });

  // Public user registration — ALWAYS creates standard role='user'
  app.post('/api/auth/register', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const displayName = String(req.body?.displayName || '').trim();
      const password = String(req.body?.password || '');

      if (!isValidEmail(email)) {
        return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
      }
      if (!displayName || displayName.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Display name must be at least 2 characters.',
        });
      }
      if (password.length < 8) {
        return res.status(400).json({
          success: false,
          error: 'Password must be at least 8 characters.',
        });
      }

      const existing = await getUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'An account with this email already exists.',
        });
      }

      const companyName = String(req.body?.companyName || '').trim();
      const skipPersonalOrg = Boolean(req.body?.skipPersonalOrg);
      const requireBufferKey = Boolean(req.body?.requireBufferKey);
      const rawBufferToken =
        typeof req.body?.bufferToken === 'string'
          ? req.body.bufferToken.trim()
          : typeof req.body?.bufferApiKey === 'string'
          ? req.body.bufferApiKey.trim()
          : '';
      const cleanedBufferToken = rawBufferToken.toLowerCase().startsWith('bearer ')
        ? rawBufferToken.slice(7).trim()
        : rawBufferToken;

      if (requireBufferKey && !skipPersonalOrg && !cleanedBufferToken) {
        return res.status(400).json({
          success: false,
          errorCode: 'BUFFER_KEY_REQUIRED',
          error: 'A valid Buffer API key is required to create your own team workspace.',
        });
      }

      let verifiedBuffer: Awaited<ReturnType<typeof fetchBufferBootstrap>> | null = null;
      if (cleanedBufferToken) {
        try {
          verifiedBuffer = await fetchBufferBootstrap(cleanedBufferToken, { forceRefresh: true });
        } catch (err: any) {
          const status = err?.statusCode === 429 ? 429 : 401;
          return res.status(status).json({
            success: false,
            errorCode: status === 429 ? 'BUFFER_RATE_LIMITED' : 'INVALID_BUFFER_KEY',
            error:
              status === 401
                ? 'Buffer API key could not be verified. Check your key and try again.'
                : redactSecrets(
                    err?.message || 'Buffer API key could not be verified right now.',
                    [cleanedBufferToken]
                  ),
          });
        }
      }

      const acceptedTermsVersion =
        typeof req.body?.acceptedTermsVersion === 'string'
          ? req.body.acceptedTermsVersion.trim().slice(0, 64)
          : null;
      const acceptedPrivacyVersion =
        typeof req.body?.acceptedPrivacyVersion === 'string'
          ? req.body.acceptedPrivacyVersion.trim().slice(0, 64)
          : null;
      // Explicitly force standard 'user' role regardless of any client payload
      const user = await createUser({
        email,
        displayName,
        companyName,
        password,
        role: 'user',
        onboardingCompleted: false,
        onboardingStep: verifiedBuffer ? 5 : 4,
        acceptedTermsVersion,
        acceptedPrivacyVersion,
      });

      let createdOrgId: string | null = null;
      if (!skipPersonalOrg) {
        const createdOrg = await ensurePersonalOrganization(
          user.id,
          companyName || `${displayName}'s Workspace`
        );
        createdOrgId = createdOrg.id;
      }

      if (verifiedBuffer && cleanedBufferToken) {
        await setUserBufferToken(user.id, cleanedBufferToken);
        if (createdOrgId) {
          const now = Date.now();
          const db = getDb();
          const connId = crypto.randomUUID();
          await replaceOrgChannels(createdOrgId, user.id, verifiedBuffer.channels);
          try {
            await db.execute({
              sql: `INSERT INTO organization_buffer_connections
                    (id, organization_id, owner_user_id, label, token_enc, status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 'connected', ?, ?)`,
              args: [
                connId,
                createdOrgId,
                user.id,
                'Primary Buffer Connection',
                encryptSecret(cleanedBufferToken),
                now,
                now,
              ],
            });
            for (const ch of verifiedBuffer.channels) {
              if (!ch?.id) continue;
              await db.execute({
                sql: `INSERT INTO organization_buffer_channels
                      (organization_id, connection_id, channel_id, owner_user_id, data_json, updated_at)
                      VALUES (?, ?, ?, ?, ?, ?)
                      ON CONFLICT(organization_id, channel_id) DO UPDATE SET
                        connection_id = excluded.connection_id,
                        owner_user_id = excluded.owner_user_id,
                        data_json = excluded.data_json,
                        updated_at = excluded.updated_at`,
                args: [
                  createdOrgId,
                  connId,
                  String(ch.id),
                  user.id,
                  JSON.stringify({ ...ch, connectionId: connId }),
                  now,
                ],
              });
            }
          } catch {
            // Optional table may not be initialized in minimal test setups
          }
        }
      }

      const session = await createSession({
        userId: user.id,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.rawToken);

      const snapshot = await buildAccountSnapshot(user);
      return res.status(201).json({
        success: true,
        isNewUser: true,
        ...snapshot,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Registration failed. Please try again.',
      });
    }
  });

  // Email + Password login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({
          success: false,
          error: 'Email and password are required.',
        });
      }

      const found = await getUserByEmail(email);
      if (!found || !verifyPassword(password, found.passwordHash)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid email or password.',
        });
      }

      if (found.status === 'suspended') {
        return res.status(403).json({
          success: false,
          errorCode: 'ACCOUNT_SUSPENDED',
          error: 'This account is suspended. Contact an administrator to restore access.',
        });
      }

      await updateLastLogin(found.id);
      const session = await createSession({
        userId: found.id,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.rawToken);

      const user = (await getUserById(found.id))!;
      const snapshot = await buildAccountSnapshot(user);
      return res.json({
        success: true,
        isNewUser: !user.hasSeenWelcome,
        ...snapshot,
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Login failed. Please try again.',
      });
    }
  });

  // Logout (revoke active session + clear HttpOnly cookies)
  app.post('/api/auth/logout', async (req, res) => {
    try {
      if (req.authSessionId && req.authUser) {
        await revokeSessionById(req.authSessionId, req.authUser.id);
      }
    } catch {
      // always clear cookies cleanly
    }
    clearSessionCookie(req, res);
    clearKeyCookie(req, res, BUFFER_COOKIE_NAME);
    clearKeyCookie(req, res, GEMINI_COOKIE_NAME);
    return res.json({ success: true });
  });

  // Current authenticated session + cross-device cloud snapshot
  app.get('/api/auth/me', async (req, res) => {
    try {
      await initDatabase();
      const adminCount = await countAdmins();
      const envAdminConfigured = Boolean((process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim());

      if (!req.authUser) {
        return res.json({
          success: true,
          authenticated: false,
          needsAdminBootstrap: adminCount === 0 && !envAdminConfigured,
        });
      }

      if (req.authUser.status === 'suspended') {
        clearSessionCookie(req, res);
        return res.status(403).json({
          success: false,
          authenticated: false,
          errorCode: 'ACCOUNT_SUSPENDED',
          error: 'This account has been suspended.',
        });
      }

      const snapshot = await buildAccountSnapshot(req.authUser);
      return res.json({
        success: true,
        authenticated: true,
        isNewUser: !req.authUser.hasSeenWelcome,
        needsAdminBootstrap: adminCount === 0 && !envAdminConfigured,
        ...snapshot,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not verify session.' });
    }
  });

  // Mark initial onboarding welcome animation seen so subsequent opens say "Welcome back, {name}!"
  app.post('/api/auth/welcome-seen', requireAuth, async (req, res) => {
    await markWelcomeSeen(req.authUser!.id);
    return res.json({ success: true });
  });

  // Forgot Password (sends email when RESEND_API_KEY is set; never leaks tokens publicly)
  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!isValidEmail(email)) {
        return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
      }

      const user = await getUserByEmail(email);
      let emailSent = false;
      if (user && user.status === 'active') {
        const rawToken = await createPasswordResetToken(user.id);
        const origin = String(req.headers.origin || process.env.APP_URL || 'http://localhost:3000').replace(
          /\/$/,
          ''
        );
        const resetUrl = `${origin}/?resetToken=${encodeURIComponent(rawToken)}`;
        emailSent = await sendResetEmailIfConfigured(email, resetUrl);
        if (!emailSent) {
          console.info(`[AutoBuffer Password Reset] Reset requested for ${email}.`);
        }
      }

      return res.json({
        success: true,
        emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
        message: Boolean((process.env.RESEND_API_KEY || '').trim())
          ? 'If an account exists for that email, a password reset link has been sent.'
          : 'Password reset recorded. Ask your administrator to issue a one-time reset link if email delivery is not configured.',
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not process password reset.' });
    }
  });

  // Complete Password Reset with single-use token
  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const token = String(req.body?.token || '').trim();
      const newPassword = String(req.body?.newPassword || '');
      if (!token) {
        return res.status(400).json({ success: false, error: 'Reset token is required.' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({
          success: false,
          error: 'New password must be at least 8 characters.',
        });
      }

      const user = await consumePasswordResetToken(token, newPassword);
      if (!user) {
        return res.status(400).json({
          success: false,
          error: 'Invalid or expired password reset link.',
        });
      }
      if (user.status === 'suspended') {
        return res.status(403).json({
          success: false,
          error: 'Account is suspended.',
        });
      }

      const session = await createSession({
        userId: user.id,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.rawToken);

      const snapshot = await buildAccountSnapshot(user);
      return res.json({
        success: true,
        isNewUser: false,
        ...snapshot,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not reset password.' });
    }
  });

  // ==========================================
  // Authenticated Account & Sync Endpoints
  // ==========================================

  app.patch('/api/account/profile', requireAuth, async (req, res) => {
    try {
      const displayName =
        req.body?.displayName !== undefined ? String(req.body.displayName).trim() : undefined;
      const email =
        req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : undefined;
      const currentPassword = String(req.body?.currentPassword || '');

      if (displayName !== undefined && displayName.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Display name must be at least 2 characters.',
        });
      }

      if (email !== undefined && email !== req.authUser!.email) {
        if (!isValidEmail(email)) {
          return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
        }
        const withHash = await getUserWithPasswordById(req.authUser!.id);
        if (!withHash || !verifyPassword(currentPassword, withHash.passwordHash)) {
          return res.status(401).json({
            success: false,
            error: 'Current password is required to change your email address.',
          });
        }
        const conflict = await getUserByEmail(email);
        if (conflict && conflict.id !== req.authUser!.id) {
          return res.status(409).json({
            success: false,
            error: 'That email address is already in use.',
          });
        }
      }

      const updated = await updateUserProfile({
        userId: req.authUser!.id,
        displayName,
        email,
      });

      return res.json({ success: true, user: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Profile update failed.' });
    }
  });

  app.post('/api/account/change-password', requireAuth, async (req, res) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 8) {
        return res.status(400).json({
          success: false,
          error: 'New password must be at least 8 characters.',
        });
      }

      const withHash = await getUserWithPasswordById(req.authUser!.id);
      if (!withHash || !verifyPassword(currentPassword, withHash.passwordHash)) {
        return res.status(401).json({
          success: false,
          error: 'Current password is incorrect.',
        });
      }

      await updateUserPassword(req.authUser!.id, newPassword);
      await revokeAllUserSessions(req.authUser!.id, req.authSessionId);

      return res.json({ success: true });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not update password.' });
    }
  });

  app.get('/api/account/sessions', requireAuth, async (req, res) => {
    const sessions = await listUserSessions(req.authUser!.id, req.authSessionId!);
    return res.json({ success: true, sessions });
  });

  app.delete('/api/account/sessions/:sessionId', requireAuth, async (req, res) => {
    const targetId = String(req.params.sessionId || '');
    const revoked = await revokeSessionById(targetId, req.authUser!.id);
    if (targetId === req.authSessionId) {
      clearSessionCookie(req, res);
    }
    return res.json({ success: revoked });
  });

  app.patch('/api/account/onboarding', requireAuth, async (req, res) => {
    try {
      const stepRaw = req.body?.onboardingStep ?? req.body?.step;
      const completedRaw =
        req.body?.onboardingCompleted ??
        req.body?.completed ??
        (req.body?.skip === true ? true : undefined);
      const companyNameRaw = req.body?.companyName;

      const updatedUser = await updateUserOnboarding(req.authUser!.id, {
        onboardingStep: stepRaw !== undefined && stepRaw !== null ? Number(stepRaw) : undefined,
        onboardingCompleted:
          completedRaw !== undefined && completedRaw !== null ? Boolean(completedRaw) : undefined,
        companyName: companyNameRaw !== undefined ? String(companyNameRaw) : undefined,
        advanceOnly: Boolean(req.body?.advanceOnly),
      });
      const preferences = await getUserPreferences(req.authUser!.id);
      return res.json({ success: true, user: updatedUser, preferences });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to save onboarding progress.',
      });
    }
  });

  app.put('/api/account/preferences', requireAuth, async (req, res) => {
    try {
      const updated = await saveUserPreferences(req.authUser!.id, req.body || {});
      return res.json({ success: true, preferences: updated });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to save preferences.' });
    }
  });

  app.post('/api/account/wallpaper', requireAuth, (req, res) => {
    wallpaperUpload.single('wallpaper')(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            error: 'Wallpaper exceeds the 1 MB limit after compression. Choose a slightly smaller image.',
          });
        }
        return res.status(400).json({
          success: false,
          error: uploadErr.message || 'Could not process wallpaper upload.',
        });
      }

      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'No wallpaper image file was provided.',
        });
      }

      if (req.file.buffer.length > WALLPAPER_MAX_BYTES) {
        return res.status(413).json({
          success: false,
          error: 'Wallpaper must be 1 MB or smaller.',
        });
      }

      const detectedMime = detectImageMimeFromMagicBytes(req.file.buffer);
      if (!detectedMime) {
        return res.status(415).json({
          success: false,
          error: 'Unsupported wallpaper format. Please upload a valid PNG, JPEG, or WebP image.',
        });
      }

      try {
        const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
        const saved = await saveUserWallpaper(req.authUser!.id, {
          mimeType: detectedMime,
          data: new Uint8Array(req.file.buffer),
          sha256,
        });
        return res.json({
          success: true,
          version: saved.sha256,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          updatedAt: saved.updatedAt,
          preferences: saved.preferences,
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || 'Failed to store custom wallpaper in cloud database.',
        });
      }
    });
  });

  app.get('/api/account/wallpaper', requireAuth, async (req, res) => {
    try {
      const record = await getUserWallpaper(req.authUser!.id);
      if (!record) {
        return res.status(404).json({ success: false, error: 'No custom wallpaper stored.' });
      }

      const etag = `"${record.sha256}"`;
      const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
      res.setHeader('ETag', etag);
      res.setHeader('X-Wallpaper-Version', record.sha256);
      res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');

      if (ifNoneMatch === etag || ifNoneMatch === record.sha256) {
        return res.status(304).end();
      }

      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Content-Length', String(record.data.byteLength));
      return res.send(Buffer.from(record.data));
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to retrieve custom wallpaper.' });
    }
  });

  app.delete('/api/account/wallpaper', requireAuth, async (req, res) => {
    try {
      const preferences = await deleteUserWallpaper(req.authUser!.id);
      return res.json({ success: true, preferences });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to remove custom wallpaper.' });
    }
  });

  // Reject cross-org parameter spoofing; otherwise resolve verified active org membership
  async function resolveScopedOrg(
    req: Request,
    res: Response,
    minRole: 'viewer' | 'editor' | 'admin' | 'owner' = 'viewer'
  ): Promise<{ id: string; name: string; role: 'owner' | 'admin' | 'editor' | 'viewer' } | null> {
    const requestedOrgId =
      typeof req.query?.organizationId === 'string' && req.query.organizationId.trim()
        ? req.query.organizationId.trim()
        : typeof req.body?.organizationId === 'string' && req.body.organizationId.trim()
        ? req.body.organizationId.trim()
        : typeof req.body?.organization_id === 'string' && req.body.organization_id.trim()
        ? req.body.organization_id.trim()
        : null;

    let org: { id: string; name: string; role: 'owner' | 'admin' | 'editor' | 'viewer' };
    if (requestedOrgId) {
      const mem = await getUserOrgMembership(req.authUser!.id, requestedOrgId);
      if (!mem) {
        res.status(403).json({
          success: false,
          errorCode: 'FORBIDDEN',
          error: 'You do not belong to the specified organization.',
        });
        return null;
      }
      org = { id: requestedOrgId, name: '', role: mem.role };
    } else {
      org = await resolveActiveOrganization(req.authUser!);
    }

    if (!hasMinOrgRole(org.role, minRole)) {
      res.status(403).json({
        success: false,
        errorCode: 'FORBIDDEN',
        error: `Insufficient permissions. Requires ${minRole} role or higher in this organization.`,
      });
      return null;
    }
    return org;
  }

  app.get('/api/account/channels', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'viewer');
      if (!org) return;
      const channels = await getOrgChannels(org.id);
      return res.json({ success: true, organizationId: org.id, channels });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load channels.' });
    }
  });

  app.put('/api/account/channels', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'admin');
      if (!org) return;
      const channels = Array.isArray(req.body?.channels) ? req.body.channels : [];
      await replaceOrgChannels(org.id, req.authUser!.id, channels);
      const saved = await getOrgChannels(org.id);
      return res.json({ success: true, organizationId: org.id, channels: saved });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to save channels.' });
    }
  });

  app.delete('/api/account/channels/:id', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'admin');
      if (!org) return;
      const removed = await removeOrgChannel(org.id, String(req.params.id || ''));
      if (!removed) {
        return res.status(404).json({
          success: false,
          error: 'Channel not found in this organization.',
        });
      }
      const channels = await getOrgChannels(org.id);
      return res.json({ success: true, organizationId: org.id, channels });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to remove channel.' });
    }
  });

  app.get('/api/posts', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'viewer');
      if (!org) return;
      const posts = await getOrgScheduledPosts(org.id);
      return res.json({ success: true, organizationId: org.id, posts });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load scheduled posts.' });
    }
  });

  app.post('/api/posts', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'editor');
      if (!org) return;
      const post = req.body;
      if (!post?.id || !post?.title || !post?.dateKey) {
        return res.status(400).json({ success: false, error: 'Missing required post fields.' });
      }
      const postId = String(post.id);
      const existing = await getOrgScheduledPostById(org.id, postId);
      const saved = await upsertOrgScheduledPost(org.id, req.authUser!.id, {
        ...post,
        id: postId,
        organizationId: org.id,
        createdByUserId: existing?.createdByUserId ?? req.authUser!.id,
      });
      return res.status(existing ? 200 : 201).json({ success: true, post: saved });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to save scheduled post.' });
    }
  });

  app.patch('/api/posts/:id', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'editor');
      if (!org) return;
      const postId = String(req.params.id || '');
      const existing = await getOrgScheduledPostById(org.id, postId);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Scheduled post not found.' });
      }
      const updated = await upsertOrgScheduledPost(org.id, req.authUser!.id, {
        ...existing,
        ...req.body,
        id: existing.id,
        organizationId: org.id,
        createdByUserId: existing.createdByUserId,
      });
      return res.json({ success: true, post: updated });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to update post.' });
    }
  });

  app.delete('/api/posts/:id', requireAuth, async (req, res) => {
    try {
      const org = await resolveScopedOrg(req, res, 'editor');
      if (!org) return;
      const deleted = await deleteOrgScheduledPost(org.id, String(req.params.id || ''));
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Scheduled post not found.' });
      }
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to delete post.' });
    }
  });
}
