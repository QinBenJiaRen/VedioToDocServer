# 🚀 快速开始指南

## 1. 基础服务启动

```bash
# 安装依赖
npm install

# 启动服务（无需数据库配置）
npm start
```

服务将在 http://localhost:3001 启动，健康检查: http://localhost:3001/health

## 2. 完整功能启动

### 步骤1: 配置Supabase

1. 访问 [Supabase](https://supabase.com) 并创建新项目
2. 在项目设置中获取以下信息：
   - **Project URL**: `https://your-project-ref.supabase.co`
   - **anon key**: 在 Settings → API 中找到
   - **service_role key**: 在 Settings → API 中找到  
   - **Database URL**: 在 Settings → Database → Connection string 中找到

### 步骤2: 配置环境变量

编辑 `.env` 文件，填入真实配置：

```bash
# Supabase配置
SUPABASE_URL=https://xxxxxxxxxxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
DATABASE_URL=postgresql://postgres:[password]@db.xxxxxxxxxxx.supabase.co:5432/postgres
```

### 步骤3: 验证配置

```bash
# 检查配置是否正确
npm run check-config
```

### 步骤4: 初始化数据库

```bash
# 创建数据库表和策略
npm run migrate
```

### 步骤5: 启动完整服务

```bash
# 开发模式（推荐）
npm run dev

# 或生产模式
npm start
```

## 3. 一键设置（推荐）

```bash
# 运行完整设置流程
npm run setup
```

这会自动运行配置检查和数据库迁移。

## 4. 功能验证

### API端点测试

```bash
# 健康检查
curl http://localhost:3001/health

# API信息
curl http://localhost:3001/api/v1
```

### Supabase Dashboard

访问您的 Supabase 项目 Dashboard:
- 查看创建的表结构
- 测试行级安全策略
- 管理用户认证

## 5. 常见问题

### Q: 服务启动但提示数据库不可用？
A: 这是正常的，您可以：
- 先测试基础API功能
- 按上述步骤配置Supabase后获得完整功能

### Q: 数据库迁移失败？
A: 请检查：
1. Supabase项目是否创建成功
2. DATABASE_URL是否正确
3. 网络连接是否正常

### Q: 如何重置数据库？
A: 在Supabase Dashboard中：
1. 进入 SQL Editor
2. 运行 `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`
3. 重新运行 `npm run migrate`

## 6. 下一步

- 配置AI服务API密钥（OpenAI等）
- 配置支付服务（可选）
- 部署到生产环境
- 设置监控和日志

## 📚 更多资源

- [Supabase配置详细说明](./SUPABASE_SETUP.md)
- [API文档](./README.md)
- [Supabase官方文档](https://supabase.com/docs)