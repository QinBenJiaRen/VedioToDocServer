const { createClient } = require('@supabase/supabase-js');
const { Pool } = require('pg');
require('dotenv').config();

// Supabase客户端配置
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
  console.warn('⚠️  Supabase配置不完整，请检查以下环境变量:');
  console.warn('   - SUPABASE_URL');
  console.warn('   - SUPABASE_ANON_KEY'); 
  console.warn('   - SUPABASE_SERVICE_ROLE_KEY');
  console.warn('   - DATABASE_URL');
  console.warn('📖 详细配置说明请参阅 SUPABASE_SETUP.md');
}

// 创建Supabase客户端
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// 创建用于服务端操作的客户端（绕过RLS）
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// PostgreSQL连接池（用于原始SQL查询）
let pool = null;

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('your-')) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    // 强制使用IPv4
    family: 4
  });
} else {
  console.warn('⚠️  DATABASE_URL未配置，数据库功能将不可用');
}

// 测试数据库连接
async function testConnection() {
  if (!pool) {
    console.warn('⚠️  数据库连接池未初始化，请配置DATABASE_URL');
    return false;
  }
  
  try {
    const client = await pool.connect();
    await client.query('SELECT NOW()');
    client.release();
    console.log('✅ Supabase数据库连接成功');
    return true;
  } catch (error) {
    console.error('❌ Supabase数据库连接失败:', error.message);
    return false;
  }
}

// 执行查询
async function query(text, params) {
  if (!pool) {
    throw new Error('数据库连接池未初始化，请配置DATABASE_URL');
  }
  
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    console.log('executed query', { text: text.substring(0, 100), duration, rows: res.rowCount });
    return res.rows;
  } catch (error) {
    console.error('Database query error:', error);
    throw error;
  }
}

// 执行事务
async function transaction(callback) {
  if (!pool) {
    throw new Error('数据库连接池未初始化，请配置DATABASE_URL');
  }
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// 获取用户（通过Supabase认证）
async function getUser(token) {
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error) throw error;
    return user;
  } catch (error) {
    console.error('获取用户失败:', error);
    return null;
  }
}

// 验证JWT Token
async function verifyToken(token) {
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    return { user, error };
  } catch (error) {
    return { user: null, error };
  }
}

module.exports = {
  supabase,
  supabaseAdmin,
  pool,
  query,
  transaction,
  testConnection,
  getUser,
  verifyToken
};