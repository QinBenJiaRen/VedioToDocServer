const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const authenticate = require('../middleware/auth');
const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// 套餐配置
const PLANS = {
  basic: {
    id: 'basic',
    name: '基础版',
    price: parseFloat(process.env.BASIC_PLAN_PRICE) || 29,
    currency: 'CNY',
    period: 'month',
    features: {
      quota: parseInt(process.env.BASIC_PLAN_QUOTA) || 50,
      maxDuration: 1800, // 30分钟
      languages: ['zh-CN', 'en-US', 'ja-JP', 'ko-KR'],
      support: 'basic'
    }
  },
  pro: {
    id: 'pro',
    name: '专业版',
    price: parseFloat(process.env.PRO_PLAN_PRICE) || 99,
    currency: 'CNY',
    period: 'month',
    features: {
      quota: parseInt(process.env.PRO_PLAN_QUOTA) || 200,
      maxDuration: 7200, // 2小时
      languages: 'all',
      batchProcessing: true,
      apiAccess: true,
      exportFormats: ['pdf', 'docx', 'markdown'],
      customTemplates: true,
      support: 'priority'
    }
  }
};

// 获取套餐列表
router.get('/plans', (req, res) => {
  res.json({
    success: true,
    data: {
      plans: Object.values(PLANS)
    }
  });
});

// 获取当前订阅
router.get('/current', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;

    const subscriptions = await query(
      `SELECT 
        plan_type,
        quota_total,
        quota_used,
        quota_remaining,
        start_date,
        end_date,
        auto_renew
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
    const planInfo = PLANS[subscription.plan_type] || null;

    res.json({
      success: true,
      data: {
        plan: subscription.plan_type,
        planName: planInfo?.name || subscription.plan_type,
        quota: {
          total: subscription.quota_total,
          used: subscription.quota_used,
          remaining: subscription.quota_remaining
        },
        period: {
          startDate: subscription.start_date,
          endDate: subscription.end_date
        },
        autoRenew: subscription.auto_renew === 1,
        features: planInfo?.features || {}
      }
    });
  } catch (error) {
    logger.error('获取订阅信息失败:', error);
    next(error);
  }
});

// 购买套餐
router.post('/purchase', authenticate, [
  body('planId').isIn(['basic', 'pro']).withMessage('无效的套餐类型'),
  body('paymentMethod').isIn(['alipay', 'wechat', 'stripe']).withMessage('无效的支付方式')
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

    const userId = req.userId;
    const { planId, paymentMethod } = req.body;

    // 获取套餐信息
    const plan = PLANS[planId];
    if (!plan) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_PLAN', message: '无效的套餐' }
      });
    }

    // 生成订单号
    const orderNo = `VTD${Date.now()}${Math.floor(Math.random() * 1000)}`;

    // 创建订单
    await query(
      `INSERT INTO orders 
       (user_id, order_no, plan_type, amount, payment_method, payment_status) 
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, orderNo, planId, plan.price, paymentMethod, 'pending']
    );

    // 根据支付方式生成支付链接
    let paymentUrl = '';
    let qrCode = '';

    switch (paymentMethod) {
      case 'alipay':
        // 这里应该调用支付宝API
        paymentUrl = `https://pay.alipay.com/order?orderNo=${orderNo}`;
        qrCode = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==`;
        break;
      case 'wechat':
        // 这里应该调用微信支付API
        paymentUrl = `https://pay.weixin.qq.com/order?orderNo=${orderNo}`;
        qrCode = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==`;
        break;
      case 'stripe':
        // 这里应该调用Stripe API
        paymentUrl = `https://checkout.stripe.com/order?orderNo=${orderNo}`;
        break;
    }

    logger.info(`创建订单: ${orderNo}, 用户: ${userId}, 套餐: ${planId}`);

    res.json({
      success: true,
      data: {
        orderId: orderNo,
        orderNo,
        amount: plan.price,
        paymentMethod,
        paymentUrl,
        qrCode: paymentMethod !== 'stripe' ? qrCode : undefined
      }
    });
  } catch (error) {
    logger.error('购买套餐失败:', error);
    next(error);
  }
});

// 支付回调（支付成功后调用）
router.post('/payment-callback', async (req, res, next) => {
  try {
    const { orderNo, transactionId, paymentMethod } = req.body;

    // TODO: 验证支付签名

    // 使用事务处理订单和订阅
    await transaction(async (connection) => {
      // 更新订单状态
      const [orderResult] = await connection.execute(
        `UPDATE orders 
         SET payment_status = ?, transaction_id = ?, paid_at = NOW() 
         WHERE order_no = ? AND payment_status = 'pending'`,
        ['paid', transactionId, orderNo]
      );

      if (orderResult.affectedRows === 0) {
        throw new Error('订单不存在或已支付');
      }

      // 获取订单信息
      const [orders] = await connection.execute(
        'SELECT user_id, plan_type FROM orders WHERE order_no = ?',
        [orderNo]
      );
      const order = orders[0];

      // 获取套餐信息
      const plan = PLANS[order.plan_type];

      // 更新或创建订阅
      const [existingSub] = await connection.execute(
        'SELECT id, plan_type FROM subscriptions WHERE user_id = ?',
        [order.user_id]
      );

      const startDate = new Date();
      const endDate = new Date(startDate);
      endDate.setMonth(endDate.getMonth() + 1); // 1个月后过期

      if (existingSub.length > 0) {
        // 更新现有订阅
        await connection.execute(
          `UPDATE subscriptions 
           SET plan_type = ?, quota_total = ?, quota_used = 0, 
               start_date = ?, end_date = ?, auto_renew = FALSE
           WHERE user_id = ?`,
          [order.plan_type, plan.features.quota, startDate, endDate, order.user_id]
        );
      } else {
        // 创建新订阅
        await connection.execute(
          `INSERT INTO subscriptions 
           (user_id, plan_type, quota_total, quota_used, start_date, end_date, auto_renew) 
           VALUES (?, ?, ?, 0, ?, ?, FALSE)`,
          [order.user_id, order.plan_type, plan.features.quota, startDate, endDate]
        );
      }
    });

    logger.info(`支付成功: ${orderNo}`);

    res.json({
      success: true,
      message: '支付成功'
    });
  } catch (error) {
    logger.error('支付回调处理失败:', error);
    next(error);
  }
});

// 取消订阅
router.post('/cancel', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;

    // 更新自动续费状态
    await query(
      'UPDATE subscriptions SET auto_renew = FALSE WHERE user_id = ?',
      [userId]
    );

    // 获取订阅到期时间
    const subscriptions = await query(
      'SELECT end_date FROM subscriptions WHERE user_id = ?',
      [userId]
    );

    logger.info(`取消订阅: 用户 ${userId}`);

    res.json({
      success: true,
      message: '订阅将在当前周期结束后取消',
      cancelAt: subscriptions[0]?.end_date
    });
  } catch (error) {
    logger.error('取消订阅失败:', error);
    next(error);
  }
});

// 获取订单历史
router.get('/orders', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;

    const orders = await query(
      `SELECT 
        order_no,
        plan_type,
        amount,
        payment_method,
        payment_status,
        created_at,
        paid_at
      FROM orders 
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 50`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        orders: orders.map(order => ({
          orderNo: order.order_no,
          planType: order.plan_type,
          planName: PLANS[order.plan_type]?.name || order.plan_type,
          amount: parseFloat(order.amount),
          paymentMethod: order.payment_method,
          paymentStatus: order.payment_status,
          createdAt: order.created_at,
          paidAt: order.paid_at
        }))
      }
    });
  } catch (error) {
    logger.error('获取订单历史失败:', error);
    next(error);
  }
});

module.exports = router;
