const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// 生成JWT Token
function generateToken(userId) {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// 注册
router.post('/register', [
  body('email').isEmail().withMessage('邮箱格式不正确'),
  body('password').isLength({ min: 6 }).withMessage('密码至少6个字符'),
  body('username').optional().isLength({ max: 100 }).withMessage('用户名最多100个字符')
], async (req, res, next) => {
  try {
    // 验证输入
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: errors.array()[0].msg }
      });
    }

    const { email, password, username } = req.body;

    // 检查邮箱是否已存在
    const existingUsers = await query('SELECT id FROM users WHERE email = ?', [email]);
    if (existingUsers.length > 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'EMAIL_EXISTS', message: '该邮箱已被注册' }
      });
    }

    // 使用事务创建用户和订阅
    const result = await transaction(async (connection) => {
      // 加密密码
      const passwordHash = await bcrypt.hash(password, 10);

      // 创建用户
      const [userResult] = await connection.execute(
        'INSERT INTO users (email, password_hash, username) VALUES (?, ?, ?)',
        [email, passwordHash, username || null]
      );
      const userId = userResult.insertId;

      // 创建免费订阅（5次免费额度）
      await connection.execute(
        'INSERT INTO subscriptions (user_id, plan_type, quota_total, quota_used) VALUES (?, ?, ?, ?)',
        [userId, 'free', parseInt(process.env.FREE_QUOTA) || 5, 0]
      );

      return userId;
    });

    // 生成Token
    const token = generateToken(result);

    logger.info(`用户注册成功: ${email}`);

    res.status(201).json({
      success: true,
      data: {
        userId: result,
        token,
        freeQuota: parseInt(process.env.FREE_QUOTA) || 5
      }
    });
  } catch (error) {
    logger.error('注册失败:', error);
    next(error);
  }
});

// 登录
router.post('/login', [
  body('email').isEmail().withMessage('邮箱格式不正确'),
  body('password').notEmpty().withMessage('密码不能为空')
], async (req, res, next) => {
  try {
    // 验证输入
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: errors.array()[0].msg }
      });
    }

    const { email, password } = req.body;

    // 查找用户
    const users = await query('SELECT id, email, password_hash, username FROM users WHERE email = ?', [email]);
    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: '邮箱或密码错误' }
      });
    }

    const user = users[0];

    // 验证密码
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: '邮箱或密码错误' }
      });
    }

    // 查询订阅信息
    const subscriptions = await query(
      'SELECT plan_type, quota_total, quota_used, quota_remaining, end_date FROM subscriptions WHERE user_id = ?',
      [user.id]
    );

    const subscription = subscriptions[0] || {
      plan_type: 'free',
      quota_total: 0,
      quota_used: 0,
      quota_remaining: 0,
      end_date: null
    };

    // 生成Token
    const token = generateToken(user.id);

    logger.info(`用户登录成功: ${email}`);

    res.json({
      success: true,
      data: {
        userId: user.id,
        token,
        username: user.username,
        email: user.email,
        subscription: {
          plan: subscription.plan_type,
          quotaTotal: subscription.quota_total,
          quotaUsed: subscription.quota_used,
          quotaRemaining: subscription.quota_remaining,
          expiresAt: subscription.end_date
        }
      }
    });
  } catch (error) {
    logger.error('登录失败:', error);
    next(error);
  }
});

// 验证Token（用于插件验证登录状态）
router.get('/verify', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({
        success: false,
        error: { code: 'NO_TOKEN', message: '未提供认证令牌' }
      });
    }

    // 验证Token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId;

    // 查询用户信息
    const users = await query('SELECT id, email, username FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: '无效的认证令牌' }
      });
    }

    // 查询订阅信息
    const subscriptions = await query(
      'SELECT plan_type, quota_total, quota_used, quota_remaining, end_date FROM subscriptions WHERE user_id = ?',
      [userId]
    );

    const subscription = subscriptions[0];

    res.json({
      success: true,
      data: {
        userId: users[0].id,
        email: users[0].email,
        username: users[0].username,
        subscription: {
          plan: subscription.plan_type,
          quotaRemaining: subscription.quota_remaining,
          expiresAt: subscription.end_date
        }
      }
    });
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: '认证令牌无效或已过期' }
      });
    }
    next(error);
  }
});

module.exports = router;
