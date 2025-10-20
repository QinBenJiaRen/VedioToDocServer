// 数据库配置文件 - 现在使用Supabase
// 导入Supabase配置
const {
  supabase,
  supabaseAdmin,
  pool,
  query: supabaseQuery,
  transaction: supabaseTransaction,
  testConnection: supabaseTestConnection,
  getUser,
  verifyToken
} = require('./supabase');

// 为了保持向后兼容，重新导出函数
const testConnection = supabaseTestConnection;
const query = supabaseQuery;
const transaction = supabaseTransaction;

module.exports = {
  // Supabase客户端
  supabase,
  supabaseAdmin,
  
  // 原始数据库连接
  pool,
  query,
  transaction,
  testConnection,
  
  // 认证相关
  getUser,
  verifyToken
};
