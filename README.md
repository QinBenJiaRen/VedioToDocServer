# Video to Doc Server

后端API服务器，为Video to Doc浏览器插件提供用户认证、配额管理和AI视频处理服务。

## 功能特性

- 🔐 用户认证系统（注册/登录/JWT）
- 💰 订阅和付费套餐管理
- 📊 配额追踪和使用记录
- 🤖 AI视频处理代理服务
- 💳 支付集成（支付宝/微信/Stripe）
- 📝 处理任务队列和状态管理

## 技术栈

- **框架**: Express.js
- **数据库**: Supabase (PostgreSQL)
- **认证**: Supabase Auth + JWT
- **日志**: Winston
- **API文档**: 见 `/BUSINESS_MODEL.md`

## 快速开始

### 1. 安装依赖

```bash
cd server
npm install
```

### 2. 配置Supabase

1. 在 [Supabase](https://supabase.com) 创建新项目
2. 复制 `.env.example` 到 `.env` 并填写配置：

```bash
cp .env.example .env
```

关键配置项：
- `SUPABASE_URL`: Supabase项目URL
- `SUPABASE_ANON_KEY`: Supabase匿名密钥
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase服务密钥  
- `DATABASE_URL`: PostgreSQL连接字符串
- `JWT_SECRET`: JWT密钥（用于兼容性）
- `*_API_KEY`: AI服务API密钥
- `*_APP_ID`: 支付服务配置

详细配置说明见 `SUPABASE_SETUP.md`

### 3. 初始化数据库

```bash
# 创建Supabase数据库表和策略
npm run migrate

# （可选）填充测试数据
npm run seed
```

**注意**: 确保已正确配置Supabase连接信息

### 4. 启动服务器

```bash
# 开发模式（自动重启）
npm run dev

# 生产模式
npm start
```

服务器默认运行在 `http://localhost:3001`

## API文档

### 基础URL
```
http://localhost:3001/api/v1
```

### 认证方式
所有需要认证的接口都需要在请求头中携带JWT Token：
```
Authorization: Bearer <your-jwt-token>
```

### 主要接口

#### 用户认证
- `POST /auth/register` - 用户注册
- `POST /auth/login` - 用户登录
- `GET /auth/verify` - 验证Token

#### 视频处理
- `POST /video/process` - 提交视频处理任务
- `GET /video/task/:taskId` - 查询任务状态
- `GET /video/history` - 获取处理历史

#### 配额管理
- `GET /quota/status` - 查询配额状态

#### 订阅管理
- `GET /subscription/plans` - 获取套餐列表
- `GET /subscription/current` - 获取当前订阅
- `POST /subscription/purchase` - 购买套餐
- `POST /subscription/cancel` - 取消订阅
- `GET /subscription/orders` - 获取订单历史

详细API文档见 `../BUSINESS_MODEL.md`

## 数据库结构

### 主要表 (Supabase/PostgreSQL)
- `auth.users` - Supabase内置用户表
- `user_profiles` - 用户资料扩展表
- `subscriptions` - 订阅和配额管理
- `usage_logs` - 使用记录
- `orders` - 订单记录
- `processing_tasks` - 处理任务

### 特性
- **UUID主键**: 所有表使用UUID代替自增ID
- **行级安全**: 启用RLS确保数据安全
- **JSONB**: 使用PostgreSQL的JSONB类型存储JSON数据
- **时区支持**: 所有时间戳使用`TIMESTAMP WITH TIME ZONE`

SQL迁移脚本见 `src/database/migrate.js`，详细配置见 `SUPABASE_SETUP.md`

## 项目结构

```
server/
├── src/
│   ├── index.js              # 应用入口
│   ├── config/
│   │   └── database.js       # 数据库配置
│   ├── middleware/
│   │   ├── auth.js           # 认证中间件
│   │   └── errorHandler.js  # 错误处理
│   ├── routes/
│   │   ├── auth.js           # 认证路由
│   │   ├── video.js          # 视频处理路由
│   │   ├── quota.js          # 配额路由
│   │   └── subscription.js   # 订阅路由
│   ├── services/
│   │   └── aiService.js      # AI服务封装
│   ├── utils/
│   │   └── logger.js         # 日志工具
│   └── database/
│       └── migrate.js        # 数据库迁移
├── logs/                     # 日志文件
├── .env.example             # 环境变量模板
└── package.json
```

## 开发说明

### 添加新的API接口

1. 在 `src/routes/` 创建路由文件
2. 在 `src/index.js` 注册路由
3. 更新API文档

### 数据库迁移

修改 `src/database/migrate.js` 后运行：
```bash
npm run migrate
```

### 日志

日志文件位于 `logs/` 目录：
- `combined.log` - 所有日志
- `error.log` - 仅错误日志

## 部署

### Docker部署

```bash
# 构建镜像
docker build -t videotodoc-server .

# 运行容器
docker run -p 3001:3001 --env-file .env videotodoc-server
```

### 传统部署

1. 安装Node.js 16+
2. 创建Supabase项目并配置环境变量
3. 运行数据库迁移
4. 使用PM2启动服务

```bash
npm install -g pm2
pm2 start src/index.js --name videotodoc-server
```

**优势**: 使用Supabase无需管理数据库服务器，自动处理备份、扩展和维护

## 安全注意事项

- 生产环境必须修改默认的JWT_SECRET
- 启用HTTPS
- 配置防火墙规则
- 定期更新依赖包
- 配置Rate Limiting
- 定期备份数据库

## 许可证

MIT

## 支持

如有问题，请提交Issue或联系技术支持。
