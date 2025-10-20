# 🎯 Supabase数据库初始化指南

由于网络连接问题，我们无法直接通过代码连接到Supabase数据库。请按照以下步骤手动完成数据库初始化：

## 方法1: 使用Supabase Dashboard（推荐）

### 步骤1: 访问Supabase Dashboard
1. 打开浏览器访问: https://supabase.com/dashboard/project/ijzapnijyfwcuuixiksx
2. 登录您的Supabase账户

### 步骤2: 打开SQL Editor
1. 在左侧菜单中点击 "SQL Editor"
2. 点击 "New query" 创建新的SQL查询

### 步骤3: 执行数据库迁移
复制并粘贴以下SQL语句到SQL Editor中，然后点击"Run"执行：

```sql
-- 1. 创建UUID扩展
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. 创建枚举类型
CREATE TYPE IF NOT EXISTS plan_type AS ENUM ('free', 'basic', 'pro');
CREATE TYPE IF NOT EXISTS task_status AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE IF NOT EXISTS usage_status AS ENUM ('success', 'failed', 'processing');
CREATE TYPE IF NOT EXISTS payment_method AS ENUM ('alipay', 'wechat', 'stripe');
CREATE TYPE IF NOT EXISTS payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');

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
  plan_type plan_type NOT NULL,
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
```

### 步骤4: 创建索引（可选但推荐）
在SQL Editor中执行以下索引创建语句：

```sql
-- 创建索引提高查询性能
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email);
CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_status ON usage_logs(status);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_tasks_user_id ON processing_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_tasks_status ON processing_tasks(status);
```

### 步骤5: 设置行级安全策略（推荐）
```sql
-- 启用行级安全
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_tasks ENABLE ROW LEVEL SECURITY;

-- 创建安全策略
CREATE POLICY "用户只能访问自己的资料" ON user_profiles FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "用户只能访问自己的订阅" ON subscriptions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "用户只能访问自己的使用记录" ON usage_logs FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "用户只能访问自己的订单" ON orders FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "用户只能访问自己的任务" ON processing_tasks FOR ALL USING (auth.uid() = user_id);
```

## 方法2: 使用完整的SQL文件
您也可以使用我们生成的完整SQL文件：

1. 打开项目根目录下的 `SUPABASE_MANUAL_MIGRATION.sql` 文件
2. 复制全部内容到Supabase的SQL Editor中
3. 点击"Run"执行

## 验证安装

执行以下SQL语句验证表是否创建成功：

```sql
-- 检查创建的表
SELECT table_name FROM information_schema.tables 
WHERE table_schema = 'public' 
ORDER BY table_name;

-- 检查枚举类型
SELECT typname FROM pg_type WHERE typtype = 'e';
```

## 完成后的操作

1. **启动服务**: 执行 `npm start` 
2. **测试连接**: 访问 http://localhost:3001/health
3. **查看表结构**: 在Supabase Dashboard的Table Editor中查看创建的表

## 注意事项

- ✅ 所有表使用UUID主键
- ✅ 启用了行级安全策略
- ✅ 设置了适当的外键约束
- ✅ 创建了查询性能索引
- ⚠️ 请确保在生产环境中调整RLS策略

完成上述步骤后，您的Supabase数据库就初始化完成了！