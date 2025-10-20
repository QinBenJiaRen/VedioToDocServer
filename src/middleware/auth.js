const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

// 认证中间件
async function authenticate(req, res, next) {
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
    req.userId = decoded.userId;
    
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: '认证令牌无效' }
      });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: { code: 'TOKEN_EXPIRED', message: '认证令牌已过期' }
      });
    }
    logger.error('认证中间件错误:', error);
    next(error);
  }
}

module.exports = authenticate;
