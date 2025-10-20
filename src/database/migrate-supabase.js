const { createClient } = require('@supabase/supabase-js');
const logger = require('../utils/logger');
require('dotenv').config();

// 使用Supabase客户端进行迁移
async function migrateWithSupabaseClient() {
  try {
    logger.info('开始使用Supabase客户端进行数据库迁移...');
    
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Supabase配置不完整');
    }
    
    // 创建Supabase客户端（使用service role key）
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
    
    logger.info('✅ Supabase客户端连接成功');
    
    // 使用RPC调用执行SQL
    const migrations = [
      // 创建UUID扩展
      `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`,
      
      // 创建枚举类型
      `DO $$ BEGIN
        CREATE TYPE plan_type AS ENUM ('free', 'basic', 'pro');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$`,
      
      `DO $$ BEGIN
        CREATE TYPE task_status AS ENUM ('pending', 'processing', 'completed', 'failed');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$`,
      
      `DO $$ BEGIN
        CREATE TYPE usage_status AS ENUM ('success', 'failed', 'processing');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$`,
      
      `DO $$ BEGIN
        CREATE TYPE payment_method AS ENUM ('alipay', 'wechat', 'stripe');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$`,
      
      `DO $$ BEGIN
        CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$`,
      
      // 用户资料表
      `CREATE TABLE IF NOT EXISTS user_profiles (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
        email VARCHAR(255) UNIQUE NOT NULL,
        username VARCHAR(100),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )`,
      
      // 订阅表
      `CREATE TABLE IF NOT EXISTS subscriptions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        plan_type plan_type DEFAULT 'free',
        quota_total INTEGER DEFAULT 5,
        quota_used INTEGER DEFAULT 0,
        quota_remaining INTEGER GENERATED ALWAYS AS (quota_total - quota_used) STORED,
        start_date TIMESTAMP WITH TIME ZONE,
        end_date TIMESTAMP WITH TIME ZONE,
        auto_renew BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )`,
      
      // 使用记录表
      `CREATE TABLE IF NOT EXISTS usage_logs (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        video_url VARCHAR(1000),
        video_title VARCHAR(500),
        video_duration INTEGER,
        processing_time INTEGER,
        status usage_status DEFAULT 'processing',
        error_message TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )`,
      
      // 订单表
      `CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        order_no VARCHAR(100) UNIQUE NOT NULL,
        plan_type plan_type NOT NULL CHECK (plan_type IN ('basic', 'pro')),
        amount DECIMAL(10, 2) NOT NULL,
        payment_method payment_method,
        payment_status payment_status DEFAULT 'pending',
        transaction_id VARCHAR(200),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        paid_at TIMESTAMP WITH TIME ZONE
      )`,
      
      // 处理任务表
      `CREATE TABLE IF NOT EXISTS processing_tasks (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        task_id VARCHAR(100) UNIQUE NOT NULL,
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        video_url VARCHAR(1000) NOT NULL,
        target_language VARCHAR(20),
        options JSONB,
        status task_status DEFAULT 'pending',
        progress INTEGER DEFAULT 0,
        result JSONB,
        error_message TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP WITH TIME ZONE
      )`
    ];
    
    // 执行每个迁移SQL
    for (let i = 0; i < migrations.length; i++) {
      const sql = migrations[i];
      logger.info(`执行迁移 ${i + 1}/${migrations.length}...`);
      
      const { error } = await supabase.rpc('exec_sql', { sql: sql });
      
      if (error) {
        // 如果是已存在的错误，忽略
        if (error.message.includes('already exists') || 
            error.message.includes('duplicate')) {
          logger.warn(`⚠️ 跳过已存在的对象: ${error.message.substring(0, 100)}`);
        } else {
          throw error;
        }
      }
    }
    
    // 创建索引
    const indexes = [
      `CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email)`,
      `CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date)`,
      `CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_usage_logs_status ON usage_logs(status)`,
      `CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON usage_logs(created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_order_no ON orders(order_no)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status)`,
      `CREATE INDEX IF NOT EXISTS idx_processing_tasks_task_id ON processing_tasks(task_id)`,
      `CREATE INDEX IF NOT EXISTS idx_processing_tasks_user_id ON processing_tasks(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_processing_tasks_status ON processing_tasks(status)`
    ];
    
    for (let i = 0; i < indexes.length; i++) {
      const sql = indexes[i];
      logger.info(`创建索引 ${i + 1}/${indexes.length}...`);
      
      const { error } = await supabase.rpc('exec_sql', { sql: sql });
      
      if (error && !error.message.includes('already exists')) {
        logger.warn(`⚠️ 索引创建警告: ${error.message.substring(0, 100)}`);
      }
    }
    
    logger.info('🎉 Supabase数据库迁移完成！');
    return true;
    
  } catch (error) {
    logger.error('❌ Supabase客户端迁移失败:', error);
    
    // 如果RPC方法不存在，提供替代方案
    if (error.message && error.message.includes('exec_sql')) {
      logger.info('💡 尝试使用Supabase Dashboard手动创建表:');
      logger.info('1. 访问 https://supabase.com/dashboard/project/ijzapnijyfwcuuixiksx');
      logger.info('2. 进入 SQL Editor');
      logger.info('3. 运行 SUPABASE_MANUAL_MIGRATION.sql 中的SQL语句');
      
      // 生成手动迁移SQL文件
      await generateManualMigrationSQL();
    }
    
    throw error;
  }
}

// 生成手动迁移SQL文件
async function generateManualMigrationSQL() {
  const fs = require('fs').promises;
  
  const sqlContent = `-- Supabase手动迁移SQL脚本
-- 在Supabase Dashboard的SQL Editor中逐个执行以下语句

-- 1. 创建UUID扩展
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. 创建枚举类型
DO $$ BEGIN
  CREATE TYPE plan_type AS ENUM ('free', 'basic', 'pro');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE task_status AS ENUM ('pending', 'processing', 'completed', 'failed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE usage_status AS ENUM ('success', 'failed', 'processing');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM ('alipay', 'wechat', 'stripe');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 3. 创建用户资料表
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) UNIQUE NOT NULL,
  username VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. 创建订阅表
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_type plan_type DEFAULT 'free',
  quota_total INTEGER DEFAULT 5,
  quota_used INTEGER DEFAULT 0,
  quota_remaining INTEGER GENERATED ALWAYS AS (quota_total - quota_used) STORED,
  start_date TIMESTAMP WITH TIME ZONE,
  end_date TIMESTAMP WITH TIME ZONE,
  auto_renew BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. 创建使用记录表
CREATE TABLE IF NOT EXISTS usage_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_url VARCHAR(1000),
  video_title VARCHAR(500),
  video_duration INTEGER,
  processing_time INTEGER,
  status usage_status DEFAULT 'processing',
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. 创建订单表
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_no VARCHAR(100) UNIQUE NOT NULL,
  plan_type plan_type NOT NULL CHECK (plan_type IN ('basic', 'pro')),
  amount DECIMAL(10, 2) NOT NULL,
  payment_method payment_method,
  payment_status payment_status DEFAULT 'pending',
  transaction_id VARCHAR(200),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  paid_at TIMESTAMP WITH TIME ZONE
);

-- 7. 创建处理任务表
CREATE TABLE IF NOT EXISTS processing_tasks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  task_id VARCHAR(100) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_url VARCHAR(1000) NOT NULL,
  target_language VARCHAR(20),
  options JSONB,
  status task_status DEFAULT 'pending',
  progress INTEGER DEFAULT 0,
  result JSONB,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP WITH TIME ZONE
);

-- 8. 创建索引
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email);
CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_status ON usage_logs(status);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON usage_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_order_no ON orders(order_no);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_processing_tasks_task_id ON processing_tasks(task_id);
CREATE INDEX IF NOT EXISTS idx_processing_tasks_user_id ON processing_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_tasks_status ON processing_tasks(status);

-- 9. 启用行级安全策略
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_tasks ENABLE ROW LEVEL SECURITY;

-- 10. 创建RLS策略
CREATE POLICY "用户只能访问自己的资料" ON user_profiles
FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "用户只能访问自己的订阅" ON subscriptions  
FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "用户只能访问自己的使用记录" ON usage_logs
FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "用户只能访问自己的订单" ON orders
FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "用户只能访问自己的任务" ON processing_tasks
FOR ALL USING (auth.uid() = user_id);
`;

  try {
    await fs.writeFile('SUPABASE_MANUAL_MIGRATION.sql', sqlContent);
    logger.info('📄 已生成手动迁移文件: SUPABASE_MANUAL_MIGRATION.sql');
  } catch (error) {
    logger.error('生成手动迁移文件失败:', error);
  }
}

// 如果直接运行此文件，则执行迁移
if (require.main === module) {
  migrateWithSupabaseClient()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = migrateWithSupabaseClient;