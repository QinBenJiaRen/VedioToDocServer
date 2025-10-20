# Supabase 配置指南

本项目已从 MySQL 迁移到 Supabase（基于 PostgreSQL）。以下是配置说明：

## 1. 创建 Supabase 项目

1. 访问 [Supabase](https://supabase.com)
2. 创建新项目
3. 记录以下信息：
   - Project URL: `https://your-project-ref.supabase.co`
   - anon (public) key
   - service_role (secret) key
   - Database password

## 2. 环境变量配置

在 `.env` 文件中配置以下变量：

```bash
# Supabase配置
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
DATABASE_URL=postgresql://postgres:your-password@db.your-project-ref.supabase.co:5432/postgres
```

## 3. 获取配置信息

### 从 Supabase Dashboard：

1. **Project URL & API Keys**:
   - 进入项目 → Settings → API
   - 复制 URL 和 Keys

2. **Database URL**:
   - 进入项目 → Settings → Database
   - 复制 Connection string (URI)

## 4. 数据库迁移

```bash
npm run migrate
```

这将创建以下表：
- `user_profiles` - 用户资料扩展表
- `subscriptions` - 订阅和配额管理
- `usage_logs` - 使用记录
- `orders` - 订单记录  
- `processing_tasks` - 处理任务

## 5. 主要变化

### 数据类型变化：
- `AUTO_INCREMENT INT` → `UUID`
- `TIMESTAMP` → `TIMESTAMP WITH TIME ZONE`
- `JSON` → `JSONB`
- `ENUM` → PostgreSQL 自定义类型

### 认证系统：
- 使用 Supabase Auth 代替自定义 JWT
- 内置用户管理和会话处理
- 支持多种认证方式（邮箱、第三方登录等）

### 安全特性：
- 启用行级安全策略 (RLS)
- 用户只能访问自己的数据
- 自动处理认证和授权

## 6. API 使用变化

### 认证中间件更新：
```javascript
// 旧方式（JWT）
const token = req.headers.authorization?.split(' ')[1];
const decoded = jwt.verify(token, process.env.JWT_SECRET);

// 新方式（Supabase）
const { user, error } = await supabase.auth.getUser(token);
```

### 数据库查询：
```javascript
// 原生 SQL（保持兼容）
const results = await query('SELECT * FROM subscriptions WHERE user_id = $1', [userId]);

// Supabase 客户端（推荐）
const { data, error } = await supabase
  .from('subscriptions')
  .select('*')
  .eq('user_id', userId);
```

## 7. 优势

1. **无需管理数据库服务器**：完全托管的 PostgreSQL
2. **实时功能**：内置实时订阅
3. **自动备份**：数据自动备份和恢复
4. **扩展性**：自动扩缩容
5. **安全性**：内置 RLS 和认证
6. **API 自动生成**：基于数据库模式自动生成 RESTful API
7. **Dashboard**：可视化数据管理界面

## 8. 注意事项

- 确保在生产环境中使用 service_role key 时要小心，它拥有完全访问权限
- RLS 策略确保数据安全，但在使用 service_role 时会被绕过
- JSON 数据现在使用 JSONB 格式，性能更好但查询语法略有不同
- 所有 ID 现在使用 UUID 而不是自增整数

## 9. 迁移清单

- [x] 安装 Supabase 和 PostgreSQL 依赖
- [x] 更新环境变量配置
- [x] 创建 Supabase 客户端配置
- [x] 更新数据库迁移脚本
- [x] 转换 SQL 语法为 PostgreSQL
- [x] 添加 RLS 策略
- [ ] 更新认证中间件
- [ ] 更新 API 路由
- [ ] 测试所有功能

## 10. 开发工具

推荐使用以下工具：
- **Supabase CLI**: 本地开发和部署
- **pgAdmin**: PostgreSQL 数据库管理
- **Supabase Studio**: 在线数据库管理界面