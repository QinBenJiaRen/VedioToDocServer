#!/usr/bin/env node
/**
 * Supabase配置验证脚本
 * 检查所有必需的环境变量是否已设置
 */

require('dotenv').config();

const requiredVars = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY', 
  'SUPABASE_SERVICE_ROLE_KEY',
  'DATABASE_URL'
];

const optionalVars = [
  'JWT_SECRET',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GOOGLE_API_KEY'
];

console.log('🔍 检查Supabase配置...\n');

let missingRequired = [];
let missingOptional = [];

// 检查必需变量
requiredVars.forEach(varName => {
  if (!process.env[varName] || process.env[varName].includes('your-')) {
    missingRequired.push(varName);
  } else {
    console.log(`✅ ${varName}: 已配置`);
  }
});

// 检查可选变量
optionalVars.forEach(varName => {
  if (!process.env[varName] || process.env[varName].includes('your-')) {
    missingOptional.push(varName);
  } else {
    console.log(`✅ ${varName}: 已配置`);
  }
});

console.log('\n📋 配置检查结果:');

if (missingRequired.length > 0) {
  console.log('\n❌ 缺少必需配置:');
  missingRequired.forEach(varName => {
    console.log(`   - ${varName}`);
  });
  
  console.log('\n🔧 配置步骤:');
  console.log('1. 在 https://supabase.com 创建新项目');
  console.log('2. 复制项目的 URL 和 API Keys');
  console.log('3. 在 .env 文件中填写正确的值');
  console.log('4. 详细说明请参阅 SUPABASE_SETUP.md');
  
  process.exit(1);
}

if (missingOptional.length > 0) {
  console.log('\n⚠️  缺少可选配置 (不影响基本功能):');
  missingOptional.forEach(varName => {
    console.log(`   - ${varName}`);
  });
}

console.log('\n🎉 Supabase配置检查通过！');
console.log('💡 现在可以运行: npm run migrate');

// 测试数据库连接
const path = require('path');
const { testConnection } = require(path.join(__dirname, '../src/config/supabase'));

testConnection()
  .then(success => {
    if (success) {
      console.log('\n✅ 数据库连接测试成功！');
      console.log('🚀 您可以开始使用服务了');
    } else {
      console.log('\n❌ 数据库连接测试失败');
      console.log('请检查 DATABASE_URL 配置和网络连接');
    }
  })
  .catch(error => {
    console.log('\n❌ 数据库连接测试出错:', error.message);
  });