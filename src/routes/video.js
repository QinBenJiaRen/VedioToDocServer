const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const authenticate = require('../middleware/auth');
const { query, transaction } = require('../config/database');
const { checkQuota, consumeQuota } = require('./quota');
const aiService = require('../services/aiService');
const logger = require('../utils/logger');

const router = express.Router();

// 提交视频处理任务
router.post('/process', authenticate, [
  body('videoUrl').isURL().withMessage('视频URL格式不正确'),
  body('targetLanguage').notEmpty().withMessage('目标语言不能为空'),
  body('options').optional().isObject().withMessage('选项必须是对象')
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
    const { videoUrl, targetLanguage, options = {} } = req.body;

    // 检查配额
    const quotaCheck = await checkQuota(userId);
    if (!quotaCheck.hasQuota) {
      const errorMessages = {
        'QUOTA_EXCEEDED': '配额已用完，请购买套餐',
        'SUBSCRIPTION_EXPIRED': '订阅已过期，请续费',
        'NO_SUBSCRIPTION': '未找到订阅信息'
      };
      
      return res.status(402).json({
        success: false,
        error: {
          code: quotaCheck.reason,
          message: errorMessages[quotaCheck.reason] || '无法处理请求',
          quotaRemaining: 0,
          upgradeUrl: 'https://videotodoc.com/pricing'
        }
      });
    }

    // 创建任务ID
    const taskId = `task_${uuidv4()}`;

    // 使用事务：创建任务并扣除配额
    await transaction(async (connection) => {
      // 创建处理任务
      await connection.execute(
        `INSERT INTO processing_tasks 
         (task_id, user_id, video_url, target_language, options, status, progress) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [taskId, userId, videoUrl, targetLanguage, JSON.stringify(options), 'pending', 0]
      );

      // 扣除配额
      await connection.execute(
        'UPDATE subscriptions SET quota_used = quota_used + 1 WHERE user_id = ?',
        [userId]
      );

      // 创建使用记录
      await connection.execute(
        'INSERT INTO usage_logs (user_id, video_url, status) VALUES (?, ?, ?)',
        [userId, videoUrl, 'processing']
      );
    });

    // 异步处理视频（在后台执行）
    processVideoInBackground(taskId, userId, videoUrl, targetLanguage, options);

    // 查询剩余配额
    const subscriptions = await query(
      'SELECT quota_remaining FROM subscriptions WHERE user_id = ?',
      [userId]
    );

    logger.info(`创建处理任务: ${taskId}, 用户: ${userId}`);

    res.json({
      success: true,
      data: {
        taskId,
        status: 'processing',
        estimatedTime: 120, // 预估处理时间（秒）
        quotaRemaining: subscriptions[0]?.quota_remaining || 0
      }
    });
  } catch (error) {
    logger.error('创建处理任务失败:', error);
    next(error);
  }
});

// 后台处理视频
async function processVideoInBackground(taskId, userId, videoUrl, targetLanguage, options) {
  const startTime = Date.now();
  
  try {
    logger.info(`开始处理视频: ${taskId}`);
    
    // 更新任务状态为处理中
    await query(
      'UPDATE processing_tasks SET status = ?, progress = ? WHERE task_id = ?',
      ['processing', 10, taskId]
    );

    // 调用AI服务处理视频
    const result = await aiService.processVideo({
      videoUrl,
      targetLanguage,
      options,
      onProgress: async (progress) => {
        // 更新处理进度
        await query(
          'UPDATE processing_tasks SET progress = ? WHERE task_id = ?',
          [progress, taskId]
        );
      }
    });

    const processingTime = Math.floor((Date.now() - startTime) / 1000);

    // 更新任务状态为完成
    await query(
      `UPDATE processing_tasks 
       SET status = ?, progress = ?, result = ?, completed_at = NOW() 
       WHERE task_id = ?`,
      ['completed', 100, JSON.stringify(result), taskId]
    );

    // 更新使用记录
    await query(
      `UPDATE usage_logs 
       SET status = ?, video_title = ?, video_duration = ?, processing_time = ?
       WHERE user_id = ? AND video_url = ? AND status = 'processing'
       ORDER BY created_at DESC LIMIT 1`,
      ['success', result.title, result.duration, processingTime, userId, videoUrl]
    );

    logger.info(`视频处理完成: ${taskId}, 耗时: ${processingTime}秒`);
  } catch (error) {
    logger.error(`视频处理失败: ${taskId}`, error);

    // 更新任务状态为失败
    await query(
      'UPDATE processing_tasks SET status = ?, error_message = ? WHERE task_id = ?',
      ['failed', error.message, taskId]
    );

    // 更新使用记录（失败也计入使用次数）
    await query(
      `UPDATE usage_logs 
       SET status = ?, error_message = ?
       WHERE user_id = ? AND video_url = ? AND status = 'processing'
       ORDER BY created_at DESC LIMIT 1`,
      ['failed', error.message, userId, videoUrl]
    );
  }
}

// 查询任务状态
router.get('/task/:taskId', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const { taskId } = req.params;

    const tasks = await query(
      `SELECT task_id, status, progress, result, error_message, created_at, completed_at
       FROM processing_tasks 
       WHERE task_id = ? AND user_id = ?`,
      [taskId, userId]
    );

    if (tasks.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'TASK_NOT_FOUND', message: '任务不存在' }
      });
    }

    const task = tasks[0];
    const response = {
      success: true,
      data: {
        taskId: task.task_id,
        status: task.status,
        progress: task.progress,
        createdAt: task.created_at
      }
    };

    // 如果任务完成，返回结果
    if (task.status === 'completed' && task.result) {
      const result = JSON.parse(task.result);
      response.data.result = {
        documentId: `doc_${taskId}`,
        title: result.title,
        content: result.content,
        timestamps: result.timestamps,
        downloadUrl: `/api/v1/documents/${taskId}/download`
      };
      response.data.completedAt = task.completed_at;
    }

    // 如果任务失败，返回错误信息
    if (task.status === 'failed') {
      response.data.errorMessage = task.error_message;
    }

    res.json(response);
  } catch (error) {
    logger.error('查询任务状态失败:', error);
    next(error);
  }
});

// 获取用户的处理历史
router.get('/history', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;

    const tasks = await query(
      `SELECT task_id, video_url, target_language, status, progress, created_at, completed_at
       FROM processing_tasks 
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [userId, limit, offset]
    );

    // 获取总数
    const [countResult] = await query(
      'SELECT COUNT(*) as total FROM processing_tasks WHERE user_id = ?',
      [userId]
    );

    res.json({
      success: true,
      data: {
        tasks: tasks.map(task => ({
          taskId: task.task_id,
          videoUrl: task.video_url,
          targetLanguage: task.target_language,
          status: task.status,
          progress: task.progress,
          createdAt: task.created_at,
          completedAt: task.completed_at
        })),
        pagination: {
          page,
          limit,
          total: countResult.total,
          totalPages: Math.ceil(countResult.total / limit)
        }
      }
    });
  } catch (error) {
    logger.error('获取处理历史失败:', error);
    next(error);
  }
});

module.exports = router;
