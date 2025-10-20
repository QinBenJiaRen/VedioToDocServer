const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const logger = require('./utils/logger');

const app = express();
const PORT = process.env.PORT || 3001;

// 安全中间件
app.use(helmet());

// CORS配置 - 允许所有来源（开发模式）
app.use(cors({
  origin: '*',
  credentials: true
}));

// Body解析
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 健康检查
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
    version: '1.0.0'
  });
});

// API信息
app.get('/api/v1', (req, res) => {
  res.json({
    name: 'Video to Doc API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: {
        register: 'POST /api/v1/auth/register',
        login: 'POST /api/v1/auth/login',
        verify: 'GET /api/v1/auth/verify'
      },
      video: {
        process: 'POST /api/v1/video/process',
        task: 'GET /api/v1/video/task/:taskId',
        history: 'GET /api/v1/video/history'
      },
      quota: {
        status: 'GET /api/v1/quota/status'
      },
      subscription: {
        plans: 'GET /api/v1/subscription/plans',
        current: 'GET /api/v1/subscription/current',
        purchase: 'POST /api/v1/subscription/purchase'
      }
    },
    documentation: 'See BUSINESS_MODEL.md for full API documentation'
  });
});

// 模拟API路由（用于测试前端）
app.get('/api/v1/subscription/plans', (req, res) => {
  res.json({
    success: true,
    data: {
      plans: [
        {
          id: 'basic',
          name: '基础版',
          price: 29,
          currency: 'CNY',
          period: 'month',
          features: {
            quota: 50,
            maxDuration: 1800,
            languages: ['zh-CN', 'en-US', 'ja-JP', 'ko-KR'],
            support: 'basic'
          }
        },
        {
          id: 'pro',
          name: '专业版',
          price: 99,
          currency: 'CNY',
          period: 'month',
          features: {
            quota: 200,
            maxDuration: 7200,
            languages: 'all',
            batchProcessing: true,
            apiAccess: true,
            exportFormats: ['pdf', 'docx', 'markdown'],
            customTemplates: true,
            support: 'priority'
          }
        }
      ]
    }
  });
});

// 404处理
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: { 
      code: 'NOT_FOUND', 
      message: '接口不存在',
      path: req.path
    }
  });
});

// 错误处理中间件
app.use((err, req, res, next) => {
  logger.error('Error:', {
    message: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method
  });

  res.status(err.statusCode || 500).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || '服务器内部错误'
    }
  });
});

// 启动服务器
app.listen(PORT, () => {
  console.log('\n🚀 Video to Doc Server Started!');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📝 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔗 Server URL: http://localhost:${PORT}`);
  console.log(`💚 Health Check: http://localhost:${PORT}/health`);
  console.log(`📚 API Info: http://localhost:${PORT}/api/v1`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('\n✅ 服务器运行正常！');
  console.log('\n📋 下一步：');
  console.log('   1. 访问 http://localhost:3001/health 测试服务器');
  console.log('   2. 访问 http://localhost:3001/api/v1 查看API列表');
  console.log('   3. 配置MySQL数据库后运行 npm run migrate');
  console.log('   4. 重启服务器启用完整API功能\n');
  
  logger.info(`🚀 Server is running on port ${PORT}`);
});

// 优雅退出
process.on('SIGTERM', () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT signal received: closing HTTP server');
  process.exit(0);
});

module.exports = app;
