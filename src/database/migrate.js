const { query } = require('../config/database');
const logger = require('../utils/logger');

// 创建数据库表
async function migrate() {
  try {
    logger.info('开始Supabase数据库迁移...');
    
    // 直接尝试执行迁移（连接会在第一个查询时建立）
    logger.info('尝试连接数据库并执行迁移...');

    // 创建UUID扩展
    await query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    logger.info('✅ UUID扩展创建成功');

    // 用户表（注意：Supabase已经有内置的auth.users表）
    // 这里创建用户资料扩展表
    await query(`
      CREATE TABLE IF NOT EXISTS user_profiles (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
        email VARCHAR(255) UNIQUE NOT NULL,
        username VARCHAR(100),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    // 创建索引
    await query(`CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id)`);
    
    logger.info('✅ 用户资料表创建成功');

    // 创建枚举类型
    await query(`
      CREATE TYPE plan_type AS ENUM ('free', 'basic', 'pro')
    `);
    
    await query(`
      CREATE TYPE task_status AS ENUM ('pending', 'processing', 'completed', 'failed')
    `);
    
    await query(`
      CREATE TYPE usage_status AS ENUM ('success', 'failed', 'processing')
    `);
    
    await query(`
      CREATE TYPE payment_method AS ENUM ('alipay', 'wechat', 'stripe')
    `);
    
    await query(`
      CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded')
    `);

    // 订阅表
    await query(`
      CREATE TABLE IF NOT EXISTS subscriptions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        plan_type plan_type DEFAULT 'free',
        quota_total INTEGER DEFAULT 5,
        quota_used INTEGER DEFAULT 0,
        start_date TIMESTAMP WITH TIME ZONE,
        end_date TIMESTAMP WITH TIME ZONE,
        auto_renew BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    // 添加计算列（PostgreSQL使用触发器实现）
    await query(`
      ALTER TABLE subscriptions 
      ADD COLUMN IF NOT EXISTS quota_remaining INTEGER GENERATED ALWAYS AS (quota_total - quota_used) STORED
    `);
    
    // 创建索引
    await query(`CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date)`);
    
    logger.info('✅ 订阅表创建成功');

    // 使用记录表
    await query(`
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
      )
    `);
    
    // 创建索引
    await query(`CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_usage_logs_status ON usage_logs(status)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON usage_logs(created_at)`);
    
    logger.info('✅ 使用记录表创建成功');

    // 订单表
    await query(`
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
      )
    `);
    
    // 创建索引
    await query(`CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_orders_order_no ON orders(order_no)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status)`);
    
    logger.info('✅ 订单表创建成功');

    // 处理任务表
    await query(`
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
      )
    `);
    
    // 创建索引
    await query(`CREATE INDEX IF NOT EXISTS idx_processing_tasks_task_id ON processing_tasks(task_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_processing_tasks_user_id ON processing_tasks(user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_processing_tasks_status ON processing_tasks(status)`);
    
    // 创建更新时间触发器
    await query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
          NEW.updated_at = CURRENT_TIMESTAMP;
          RETURN NEW;
      END;
      $$ language 'plpgsql'
    `);
    
    await query(`
      CREATE TRIGGER update_processing_tasks_updated_at 
      BEFORE UPDATE ON processing_tasks 
      FOR EACH ROW 
      EXECUTE FUNCTION update_updated_at_column()
    `);
    
    await query(`
      CREATE TRIGGER update_subscriptions_updated_at 
      BEFORE UPDATE ON subscriptions 
      FOR EACH ROW 
      EXECUTE FUNCTION update_updated_at_column()
    `);
    
    await query(`
      CREATE TRIGGER update_user_profiles_updated_at 
      BEFORE UPDATE ON user_profiles 
      FOR EACH ROW 
      EXECUTE FUNCTION update_updated_at_column()
    `);
    
    logger.info('✅ 处理任务表创建成功');

    // 启用行级安全策略（RLS）
    await query(`ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY`);
    await query(`ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY`);
    await query(`ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY`);
    await query(`ALTER TABLE orders ENABLE ROW LEVEL SECURITY`);
    await query(`ALTER TABLE processing_tasks ENABLE ROW LEVEL SECURITY`);
    
    // 创建RLS策略
    await query(`
      CREATE POLICY "用户只能访问自己的资料" ON user_profiles
      FOR ALL USING (auth.uid() = user_id)
    `);
    
    await query(`
      CREATE POLICY "用户只能访问自己的订阅" ON subscriptions  
      FOR ALL USING (auth.uid() = user_id)
    `);
    
    await query(`
      CREATE POLICY "用户只能访问自己的使用记录" ON usage_logs
      FOR ALL USING (auth.uid() = user_id)
    `);
    
    await query(`
      CREATE POLICY "用户只能访问自己的订单" ON orders
      FOR ALL USING (auth.uid() = user_id)
    `);
    
    await query(`
      CREATE POLICY "用户只能访问自己的任务" ON processing_tasks
      FOR ALL USING (auth.uid() = user_id)
    `);

    logger.info('✅ 行级安全策略创建成功');
    logger.info('🎉 Supabase数据库迁移完成！');
  } catch (error) {
    // 忽略一些可能的错误（如已存在的类型、表等）
    if (error.message.includes('already exists') || 
        error.message.includes('duplicate key') ||
        error.message.includes('does not exist')) {
      logger.warn('⚠️ 数据库迁移警告（可忽略）:', error.message);
    } else {
      logger.error('❌ 数据库迁移失败:', error);
      throw error;
    }
  }
}

// 如果直接运行此文件，则执行迁移
if (require.main === module) {
  migrate()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = migrate;
