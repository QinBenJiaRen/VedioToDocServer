const express = require('express');
const authenticate = require('../middleware/auth');
const { query } = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// 查询配额状态
router.get('/status', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;

    // 查询订阅信息
    const subscriptions = await query(
      `SELECT 
        plan_type,
        quota_total,
        quota_used,
        quota_remaining,
        start_date,
        end_date
      FROM subscriptions 
      WHERE user_id = ?`,
      [userId]
    );

    if (subscriptions.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NO_SUBSCRIPTION', message: '未找到订阅信息' }
      });
    }

    const subscription = subscriptions[0];

    // 查询最近7天的使用历史
    const usageHistory = await query(
      `SELECT 
        DATE(created_at) as date,
        COUNT(*) as count
      FROM usage_logs
      WHERE user_id = ? 
        AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        AND status = 'success'
      GROUP BY DATE(created_at)
      ORDER BY date DESC`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        plan: subscription.plan_type,
        quotaTotal: subscription.quota_total,
        quotaUsed: subscription.quota_used,
        quotaRemaining: subscription.quota_remaining,
        periodStart: subscription.start_date,
        periodEnd: subscription.end_date,
        usageHistory: usageHistory.map(row => ({
          date: row.date,
          count: row.count
        }))
      }
    });
  } catch (error) {
    logger.error('查询配额失败:', error);
    next(error);
  }
});

// 检查是否有足够配额
async function checkQuota(userId) {
  const subscriptions = await query(
    'SELECT quota_remaining, end_date FROM subscriptions WHERE user_id = ?',
    [userId]
  );

  if (subscriptions.length === 0) {
    return { hasQuota: false, reason: 'NO_SUBSCRIPTION' };
  }

  const subscription = subscriptions[0];

  // 检查配额是否用完
  if (subscription.quota_remaining <= 0) {
    return { hasQuota: false, reason: 'QUOTA_EXCEEDED' };
  }

  // 检查订阅是否过期（付费套餐）
  if (subscription.end_date && new Date(subscription.end_date) < new Date()) {
    return { hasQuota: false, reason: 'SUBSCRIPTION_EXPIRED' };
  }

  return { hasQuota: true, remaining: subscription.quota_remaining };
}

// 扣除配额
async function consumeQuota(userId) {
  const result = await query(
    'UPDATE subscriptions SET quota_used = quota_used + 1 WHERE user_id = ? AND quota_remaining > 0',
    [userId]
  );

  return result.affectedRows > 0;
}

module.exports = router;
module.exports.checkQuota = checkQuota;
module.exports.consumeQuota = consumeQuota;
